import "server-only";

import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PDFDocumentLoadingTask } from "pdfjs-dist/types/src/display/api";
import type { PdfImportAnalysis } from "./types";
import { normalizedPdfText } from "./model";
import { PdfImportFailure, pdfImportCauseCode, pdfImportCauseName, pdfImportErrorCode, type PdfImportStage } from "./errors";

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_PDF_PAGES = 100;
const MAX_EXTRACTED_CHARACTERS = 1_000_000;

type PdfTextItem = { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean };
type LineRun = { text: string; marks?: Array<{ type: string; attrs?: Record<string, unknown> }> };
type TextLine = { y: number; x: number; height: number; runs: LineRun[]; text: string; size: number; bold: boolean; italic: boolean; sourcePage: number; columnLike?: boolean };
type PdfAnnotation = { subtype?: string; url?: string; unsafeUrl?: string; rect?: number[] };
type ParsedBlock = { node: Record<string, unknown>; sourcePages: number[]; heading?: { text: string; level: number } };

export function safePdfLink(value: string | undefined) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; }
}

function annotationFor(item: PdfTextItem, annotations: PdfAnnotation[]) {
  const left = item.transform[4] ?? 0;
  const baseline = item.transform[5] ?? 0;
  const top = baseline + Math.max(item.height, 1);
  const right = left + Math.max(item.width, 1);
  for (const annotation of annotations) {
    const href = safePdfLink(annotation.url ?? annotation.unsafeUrl);
    const rect = annotation.rect;
    if (annotation.subtype !== "Link" || !href || !rect || rect.length !== 4) continue;
    const [x1, y1, x2, y2] = rect;
    const centerX = left + (right - left) / 2; const centerY = baseline + (top - baseline) / 2;
    if (centerX >= x1 && centerX <= x2 && centerY >= y1 && centerY <= y2) return href;
  }
  return null;
}

function makeLine(items: PdfTextItem[], styles: Record<string, { fontFamily?: string }>, fontNames: Map<string, string>, annotations: PdfAnnotation[], sourcePage: number): TextLine {
  const sorted = [...items].sort((a, b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
  const runs: LineRun[] = [];
  let previousItem: PdfTextItem | undefined;
  let columnLike = false;
  for (const item of sorted) {
    const text = item.str;
    if (!text) continue;
    const gap = previousItem ? (item.transform[4] ?? 0) - ((previousItem.transform[4] ?? 0) + previousItem.width) : 0;
    if (previousItem && gap > Math.max(48, Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0) * 5)) columnLike = true;
    if (runs.length && gap > Math.max(1.8, Math.abs(item.transform[3] ?? 0) * 0.15) && !runs.at(-1)?.text.endsWith(" ")) runs.push({ text: " " });
    const font = `${item.fontName} ${fontNames.get(item.fontName) ?? ""} ${styles[item.fontName]?.fontFamily ?? ""}`.toLowerCase();
    const marks: NonNullable<LineRun["marks"]> = [];
    if (/bold|black|heavy|semibold|demi/.test(font)) marks.push({ type: "bold" });
    if (/italic|oblique/.test(font)) marks.push({ type: "italic" });
    const link = annotationFor(item, annotations);
    if (link) marks.push({ type: "link", attrs: { href: link, target: "_blank", rel: "noopener noreferrer" } });
    const previous = runs.at(-1);
    if (previous && JSON.stringify(previous.marks ?? []) === JSON.stringify(marks)) previous.text += text;
    else runs.push({ text, ...(marks.length ? { marks } : {}) });
    previousItem = item;
  }
  const text = normalizedPdfText(runs.map((run) => run.text).join(""));
  return { y: Math.max(...sorted.map((item) => item.transform[5] ?? 0)), x: sorted[0]?.transform[4] ?? 0,
    height: Math.max(...sorted.map((item) => Math.abs(item.height) || Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0) || 10)), runs,
    text, size: Math.max(...sorted.map((item) => Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0))), bold: runs.some((run) => run.marks?.some((mark) => mark.type === "bold")),
    italic: runs.some((run) => run.marks?.some((mark) => mark.type === "italic")), sourcePage, columnLike };
}

async function fontNamesForPage(page: { commonObjs: { get: (id: string, callback?: (data: unknown) => void, errorCallback?: (reason: unknown) => void) => unknown } }, items: PdfTextItem[]) {
  const names = new Map<string, string>();
  await Promise.all([...new Set(items.map((item) => item.fontName))].map((id) => new Promise<void>((resolve) => {
    page.commonObjs.get(id, (font) => {
      const record = font && typeof font === "object" ? font as Record<string, unknown> : {};
      const name = typeof record.name === "string" ? record.name : typeof record.loadedName === "string" ? record.loadedName : id;
      names.set(id, `${name} ${record.bold === true ? "Bold" : ""} ${record.italic === true ? "Italic" : ""}`); resolve();
    }, () => { names.set(id, id); resolve(); });
  })));
  return names;
}

function linesFromItems(items: PdfTextItem[], styles: Record<string, { fontFamily?: string }>, fontNames: Map<string, string>, annotations: PdfAnnotation[], sourcePage: number) {
  const sorted = items.filter((item) => normalizedPdfText(item.str)).sort((a, b) => (b.transform[5] ?? 0) - (a.transform[5] ?? 0) || (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
  const groups: PdfTextItem[][] = [];
  for (const item of sorted) {
    const y = item.transform[5] ?? 0;
    const group = groups.find((candidate) => Math.abs((candidate[0]?.transform[5] ?? y) - y) <= Math.max(2, Math.abs(item.height) * 0.35));
    if (group) group.push(item); else groups.push([item]);
  }
  return groups.map((group) => makeLine(group, styles, fontNames, annotations, sourcePage)).filter((line) => line.text);
}

function listNode(lines: TextLine[], ordered: boolean) {
  const items = lines.map((line) => {
    const expression = ordered ? /^\s*(?:\d+[.)]|[a-zA-Z][.)])\s+/ : /^\s*[•●▪◦*-]\s+/;
    const runs = line.runs.map((run, index) => ({ ...run, text: index === 0 ? run.text.replace(expression, "") : run.text }));
    return { type: "listItem", content: [{ type: "paragraph", content: runs.map((run) => ({ type: "text", text: run.text, ...(run.marks?.length ? { marks: run.marks } : {}) })) }] };
  });
  return { type: ordered ? "orderedList" : "bulletList", content: items };
}

function mainHeading(line: TextLine, medianSize: number, gapBefore: number, gapAfter: number) {
  const short = line.text.length <= 110 && line.text.split(/\s+/).length <= 16;
  const visuallySeparated = gapBefore > Math.max(line.height * 0.8, 8) && gapAfter > Math.max(line.height * 0.45, 5)
    || gapBefore === Infinity && gapAfter > 0;
  const distinctlyLarger = line.size >= medianSize * 1.3;
  return short && distinctlyLarger && visuallySeparated;
}

function collectBlocksWithHeadings(lines: TextLine[], medianSize: number): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const pageLeft = new Map<number, number>();
  for (const line of lines) pageLeft.set(line.sourcePage, Math.min(pageLeft.get(line.sourcePage) ?? line.x, line.x));
  function indentedList(index: number) {
    const line = lines[index]; const next = lines[index + 1];
    return Boolean(next && next.sourcePage === line.sourcePage && Math.abs(line.x - next.x) <= 8
      && line.x >= (pageLeft.get(line.sourcePage) ?? line.x) + 10 && line.text.length < 150 && next.text.length < 150);
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i]; const previous = lines[i - 1]?.sourcePage === line.sourcePage ? lines[i - 1] : undefined;
    const next = lines[i + 1]?.sourcePage === line.sourcePage ? lines[i + 1] : undefined;
    const gapBefore = previous ? previous.y - line.y - previous.height : Infinity;
    const gapAfter = next ? line.y - next.y - line.height : Infinity;
    if (mainHeading(line, medianSize, gapBefore, gapAfter)) {
      blocks.push({ node: {}, sourcePages: [line.sourcePage], heading: { text: line.text, level: line.size >= medianSize * 1.65 ? 2 : 3 } }); i++; continue;
    }
    const listType = /^\s*[•●▪◦*-]\s+/.test(line.text) ? "bullet" : /^\s*(?:\d+[.)]|[a-zA-Z][.)])\s+/.test(line.text) ? "ordered" : indentedList(i) ? "bullet" : null;
    if (listType) {
      const collected = [line];
      const expression = listType === "bullet" ? /^\s*[•●▪◦*-]\s+/ : /^\s*(?:\d+[.)]|[a-zA-Z][.)])\s+/;
      const baseX = line.x;
      while (i + 1 < lines.length && (expression.test(lines[i + 1].text) || listType === "bullet"
        && lines[i + 1].sourcePage === line.sourcePage && Math.abs(lines[i + 1].x - baseX) <= 8
        && lines[i + 1].x >= (pageLeft.get(line.sourcePage) ?? baseX) + 10 && lines[i + 1].text.length < 150)) collected.push(lines[++i]);
      blocks.push({ node: listNode(collected, listType === "ordered"), sourcePages: [...new Set(collected.map((entry) => entry.sourcePage))] }); i++; continue;
    }
    const paragraph = [line];
    while (i + 1 < lines.length) {
      const current = lines[i]; const following = lines[i + 1];
      const samePage = current.sourcePage === following.sourcePage;
      const gap = samePage ? current.y - following.y - current.height : 0;
      const nextLine = lines[i + 2]?.sourcePage === following.sourcePage ? lines[i + 2] : undefined;
      const nextGap = nextLine ? following.y - nextLine.y - following.height : Infinity;
      if (mainHeading(following, medianSize, samePage ? gap : Infinity, nextGap) || /^\s*(?:[•●▪◦*-]|\d+[.)])\s+/.test(following.text)
        || indentedList(i + 1) || samePage && gap > Math.max(current.height * 0.8, 8)) break;
      paragraph.push(following); i++;
    }
    const content = paragraph.flatMap((entry, index) => [...(index ? [{ type: "hardBreak" }] : []), ...entry.runs.map((run) => ({ type: "text", text: run.text, ...(run.marks?.length ? { marks: run.marks } : {}) }))]);
    blocks.push({ node: { type: "paragraph", content }, sourcePages: [...new Set(paragraph.map((entry) => entry.sourcePage))] });
    i++;
  }
  return blocks;
}

function sectionPages(blocks: ParsedBlock[], pageWarnings: Map<number, string[]>) {
  const sections: PdfImportAnalysis["pages"] = [];
  let title = "";
  let body: Array<Record<string, unknown>> = [];
  let sourcePages = new Set<number>();
  function flush() {
    if (!title && !body.length) return;
    const displayTitle = title || (sections.length ? `Imported Section ${sections.length + 1}` : "Imported material");
    const warnings = [...new Set([...sourcePages].flatMap((page) => pageWarnings.get(page) ?? []))];
    if (!body.length) warnings.push("This detected section has a title but no body text; add content before publishing.");
    sections.push({ id: crypto.randomUUID(), title: displayTitle, sourcePages: [...sourcePages].sort((a, b) => a - b), content: { type: "doc", content: body }, warnings, needsReview: warnings.length > 0 });
    title = ""; body = []; sourcePages = new Set();
  }
  for (const block of blocks) {
    if (block.heading?.level === 2) { flush(); title = block.heading.text; }
    else if (block.heading) body.push({ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: block.heading.text }] });
    else body.push(block.node);
    block.sourcePages.forEach((page) => sourcePages.add(page));
  }
  flush();
  if (!sections.length) sections.push({ id: crypto.randomUUID(), title: "Imported material", sourcePages: [], content: { type: "doc", content: [] }, warnings: [], needsReview: true });
  return sections;
}

export async function extractSessionMaterialPdf(input: Uint8Array): Promise<PdfImportAnalysis> {
  if (input.byteLength > MAX_PDF_BYTES) throw new Error("PDF_FILE_TOO_LARGE");
  if (input.byteLength < 8 || new TextDecoder().decode(input.slice(0, 5)) !== "%PDF-") throw new Error("INVALID_PDF");
  let loadingTask: PDFDocumentLoadingTask | null = null;
  let stage: PdfImportStage = "document_open";
  try {
    loadingTask = getDocument({ data: input, useSystemFonts: true, stopAtErrors: true });
    const pdf = await loadingTask.promise;
    stage = "document_metadata";
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error("PDF_TOO_MANY_PAGES");
    const allLines: TextLine[] = [];
    const pageWarnings = new Map<number, string[]>();
    const scannedPages: number[] = [];
    let characters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      stage = "page_load";
      const page = await pdf.getPage(pageNumber);
      stage = "text_extraction";
      const textContent = await page.getTextContent();
      stage = "annotation_extraction";
      const annotations = await page.getAnnotations();
      stage = "operator_analysis";
      const operators = await page.getOperatorList();
      const items = textContent.items.filter((item) => "str" in item && typeof item.str === "string" && Array.isArray(item.transform)).map((item) => item as PdfTextItem);
      stage = "font_metadata";
      const fontNames = await fontNamesForPage(page, items);
      stage = "layout_reconstruction";
      const pageLines = linesFromItems(items, textContent.styles as Record<string, { fontFamily?: string }>, fontNames, annotations as PdfAnnotation[], pageNumber);
      characters += pageLines.reduce((count, line) => count + line.text.length, 0);
      if (characters > MAX_EXTRACTED_CHARACTERS) throw new Error("PDF_TEXT_TOO_LARGE");
      if (!pageLines.length) scannedPages.push(pageNumber);
      allLines.push(...pageLines);
      const warnings: string[] = [];
      const imageOps = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup]);
      if (operators.fnArray.some((fn) => imageOps.has(fn))) warnings.push("Images or diagrams are present; they are not converted and need manual review.");
      const xPositions = pageLines.map((line) => Math.round(line.x / 8));
      if (pageLines.some((line) => line.columnLike) || new Set(xPositions).size >= 3 && pageLines.length > 8) warnings.push("Multiple text columns or table-like alignment may need manual review.");
      if (warnings.length) pageWarnings.set(pageNumber, warnings);
    }
    if (scannedPages.length) throw new Error(`PDF_NO_EXTRACTABLE_TEXT:${scannedPages.join(",")}`);
    const sizes = allLines.map((line) => line.size).filter((size) => size > 0).sort((a, b) => a - b);
    const medianSize = sizes[Math.floor(sizes.length / 2)] ?? 12;
    stage = "logical_section_detection";
    const blocks = collectBlocksWithHeadings(allLines, medianSize);
    const pages = sectionPages(blocks, pageWarnings);
    const warnings = [...new Set(["Section boundaries are inferred from text size and spacing; review the proposed organization and formatting before adding it.", ...pages.flatMap((page) => page.warnings)])];
    return { pageCount: pdf.numPages, pages, warnings };
  } catch (error) {
    if (error instanceof PdfImportFailure) throw error;
    const code = pdfImportErrorCode(error);
    const message = error instanceof Error && /^(PDF_FILE_TOO_LARGE|INVALID_PDF|PDF_TOO_MANY_PAGES|PDF_TEXT_TOO_LARGE|PDF_NO_EXTRACTABLE_TEXT:)/.test(error.message)
      ? error.message
      : code;
    throw new PdfImportFailure(code, stage, pdfImportCauseName(error), message, pdfImportCauseCode(error));
  } finally {
    if (loadingTask) await loadingTask.destroy();
  }
}
