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
type TextLine = { y: number; x: number; width: number; height: number; pageHeight: number; pageWidth: number; runs: LineRun[]; text: string; size: number; bold: boolean; italic: boolean; sourcePage: number; columnLike?: boolean };
type PdfAnnotation = { subtype?: string; url?: string; unsafeUrl?: string; rect?: number[] };
type ParsedBlock = { node: Record<string, unknown>; sourcePages: number[]; heading?: { text: string; level: number } };
type ListMarker = { kind: "bullet" | "ordered"; text: string; indent: number };
type ListEntry = { marker: ListMarker; lines: TextLine[] };

const wingdingsSymbols: Record<number, string> = { 0xf04a: "☺" };

export function normalizePdfGlyphs(text: string, fontName: string) {
  if (!/wingdings/i.test(fontName)) return text;
  return [...text].map((character) => wingdingsSymbols[character.codePointAt(0) ?? -1] ?? character).join("");
}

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

function makeLine(items: PdfTextItem[], styles: Record<string, { fontFamily?: string }>, fontNames: Map<string, string>, annotations: PdfAnnotation[], sourcePage: number, pageHeight: number, pageWidth: number): TextLine {
  const sorted = [...items].sort((a, b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
  const runs: LineRun[] = [];
  let previousItem: PdfTextItem | undefined;
  let columnLike = false;
  for (const item of sorted) {
    const font = `${item.fontName} ${fontNames.get(item.fontName) ?? ""} ${styles[item.fontName]?.fontFamily ?? ""}`.toLowerCase();
    const text = normalizePdfGlyphs(item.str, font);
    if (!text) continue;
    const gap = previousItem ? (item.transform[4] ?? 0) - ((previousItem.transform[4] ?? 0) + previousItem.width) : 0;
    if (previousItem && gap > Math.max(48, Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0) * 5)) columnLike = true;
    if (runs.length && gap > Math.max(1.8, Math.abs(item.transform[3] ?? 0) * 0.15) && !runs.at(-1)?.text.endsWith(" ")) runs.push({ text: " " });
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
  const x = sorted[0]?.transform[4] ?? 0;
  const right = Math.max(...sorted.map((item) => (item.transform[4] ?? 0) + Math.max(item.width, 0)));
  return { y: Math.max(...sorted.map((item) => item.transform[5] ?? 0)), x, width: Math.max(0, right - x), pageHeight, pageWidth,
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

function linesFromItems(items: PdfTextItem[], styles: Record<string, { fontFamily?: string }>, fontNames: Map<string, string>, annotations: PdfAnnotation[], sourcePage: number, pageHeight: number, pageWidth: number) {
  const sorted = items.filter((item) => normalizedPdfText(item.str)).sort((a, b) => (b.transform[5] ?? 0) - (a.transform[5] ?? 0) || (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
  const groups: PdfTextItem[][] = [];
  for (const item of sorted) {
    const y = item.transform[5] ?? 0;
    const group = groups.find((candidate) => Math.abs((candidate[0]?.transform[5] ?? y) - y) <= Math.max(2, Math.abs(item.height) * 0.35));
    if (group) group.push(item); else groups.push([item]);
  }
  return groups.map((group) => makeLine(group, styles, fontNames, annotations, sourcePage, pageHeight, pageWidth)).filter((line) => line.text);
}

function listMarker(line: TextLine): ListMarker | null {
  // PDF.js exposes the supplied handout's bullet as U+F0B7. Other private-use
  // glyphs are left untouched unless their meaning is known.
  const bullet = /^\s*[•●▪◦*\uF0B7-]\s+/.exec(line.text);
  if (bullet) return { kind: "bullet", text: bullet[0], indent: line.x };
  const ordered = /^\s*(?:\d+[.)]|[a-zA-Z][.)])\s+/.exec(line.text);
  return ordered ? { kind: "ordered", text: ordered[0], indent: line.x } : null;
}

function removeMarker(runs: LineRun[], markerLength: number) {
  let remaining = markerLength;
  const stripped = runs.map((run) => {
    const count = Math.min(remaining, run.text.length);
    remaining -= count;
    return { ...run, text: run.text.slice(count) };
  }).filter((run) => run.text.length > 0);
  if (stripped.length) stripped[0] = { ...stripped[0]!, text: stripped[0]!.text.replace(/^\s+/, "") };
  return stripped;
}

function appendLineRuns(target: LineRun[], source: LineRun[]) {
  const next = source.filter((run) => run.text.length > 0);
  if (!next.length) return;
  const previousText = target.at(-1)?.text ?? "";
  const nextText = next[0]?.text ?? "";
  const previousRun = target.at(-1);
  const previousIsLinkedUrl = previousRun?.marks?.some((mark) => mark.type === "link");
  const previousIsWrappedUrl = /https?:\/\/[^\s]*[-/?&=#]$/i.test(previousText)
    || previousIsLinkedUrl && /[-/?&=#]$/.test(previousText);
  const nextContinuesUrl = /^[a-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+/i.test(nextText);
  if (previousText && !/\s$/.test(previousText) && !/^[,.;:!?%)\]}]/.test(nextText) && !(previousIsWrappedUrl && nextContinuesUrl)) target.push({ text: " " });
  target.push(...next.map((run) => ({ ...run, marks: run.marks ? [...run.marks] : undefined })));
}

function listNode(entries: ListEntry[]): Record<string, unknown> {
  const root: { type: string; content: Array<{ type: "listItem"; content: Array<Record<string, unknown>> }> } = {
    type: entries[0]?.marker.kind === "ordered" ? "orderedList" : "bulletList", content: [],
  };
  const stack: Array<{ indent: number; list: typeof root; lastItem?: (typeof root.content)[number] }> = [{ indent: entries[0]?.marker.indent ?? 0, list: root }];
  for (const entry of entries) {
    while (stack.length > 1 && entry.marker.indent < stack.at(-1)!.indent - 8) stack.pop();
    let parent = stack.at(-1)!;
    if (entry.marker.indent > parent.indent + 8 && parent.lastItem) {
      const nested = { type: entry.marker.kind === "ordered" ? "orderedList" : "bulletList", content: [] as (typeof root.content) };
      parent.lastItem.content.push(nested);
      stack.push({ indent: entry.marker.indent, list: nested });
      parent = stack.at(-1)!;
    }
    const runs: LineRun[] = [];
    entry.lines.forEach((line, index) => appendLineRuns(runs, index === 0 ? removeMarker(line.runs, entry.marker.text.length) : line.runs));
    const paragraph = { type: "paragraph", content: runs.map((run) => ({ type: "text", text: run.text, ...(run.marks?.length ? { marks: run.marks } : {}) })) };
    const item = { type: "listItem" as const, content: [paragraph] as Array<Record<string, unknown>> };
    parent.list.content.push(item);
    parent.lastItem = item;
  }
  return root;
}

function mainHeading(line: TextLine, medianSize: number, gapBefore: number, gapAfter: number) {
  const text = line.text.trim();
  const short = text.length <= 110 && text.split(/\s+/).length <= 16;
  const url = /(?:https?:\/\/|www\.)\S+/i.test(text);
  const instruction = /^(?:first|second|third|last)\b/i.test(text);
  if (url || instruction) return false;
  const visuallySeparated = gapBefore > Math.max(line.height * 0.55, 6) && gapAfter >= 0
    || gapBefore === Infinity && gapAfter > 0;
  const distinctStyle = line.size >= medianSize * 1.3
    || line.bold && line.size >= medianSize * 1.05 && visuallySeparated
    || line.bold && isCentered(line) && line.size >= medianSize * 1.05
    || line.bold && /:\s*$/.test(text) && line.size >= medianSize * 0.95;
  return short && distinctStyle && visuallySeparated;
}

function startsInstruction(line: TextLine) {
  return /^(?:first|second|third|last)\b/i.test(line.text.trim());
}

function isStandaloneUrl(line: TextLine) {
  return /^(?:https?:\/\/|www\.)\S+$/i.test(line.text.trim());
}

function urlLineContinues(previous: TextLine, following: TextLine) {
  return isStandaloneUrl(previous)
    && /[-/?&=#]$/.test(previous.text.trim())
    && /^[a-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+/i.test(following.text.trim());
}

function isStandaloneBoldLabel(line: TextLine, gapBefore: number, gapAfter: number, medianSize: number) {
  const text = line.text.trim();
  const visibleRuns = line.runs.filter((run) => run.text.trim());
  const isEntirelyBold = visibleRuns.length > 0 && visibleRuns.every((run) => run.marks?.some((mark) => mark.type === "bold"));
  const hasBreathingRoom = gapBefore > Math.max(2, line.height * 0.2) && gapAfter > Math.max(2, line.height * 0.2);
  return isEntirelyBold
    && /:\s*$/.test(text)
    && text.length <= 80
    && line.size >= medianSize * 0.8
    && line.size <= medianSize * 1.25
    && hasBreathingRoom;
}

type DocumentTitle = { text: string; line: TextLine };

function decorationKey(line: TextLine) {
  const band = line.y <= line.pageHeight * 0.1 ? "bottom" : line.y >= line.pageHeight * 0.9 ? "top" : null;
  if (!band) return null;
  const text = line.text.toLocaleLowerCase().replace(/\bpage\s+\d+\s*$/i, "page #").replace(/^\d{1,4}$/, "#");
  return `${band}:${normalizedPdfText(text)}`;
}

function isCentered(line: TextLine) {
  return Math.abs(line.x + line.width / 2 - line.pageWidth / 2) <= line.pageWidth * 0.15;
}

function detectPageDecorations(lines: TextLine[], medianSize: number): { lines: Set<TextLine>; title?: DocumentTitle } {
  const occurrences = new Map<string, TextLine[]>();
  for (const line of lines) {
    const key = decorationKey(line);
    if (!key) continue;
    occurrences.set(key, [...(occurrences.get(key) ?? []), line]);
  }
  const repeated = [...occurrences.values()].filter((matches) => {
    const uniquePages = new Set(matches.map((line) => line.sourcePage));
    const xSpread = Math.max(...matches.map((line) => line.x)) - Math.min(...matches.map((line) => line.x));
    const ySpread = Math.max(...matches.map((line) => line.y)) - Math.min(...matches.map((line) => line.y));
    const maxPositionDrift = Math.max(24, (matches[0]?.pageWidth ?? 612) * 0.05);
    return uniquePages.size >= 2 && xSpread <= maxPositionDrift && ySpread <= Math.max(18, (matches[0]?.height ?? 12) * 1.5);
  });
  const decorations = new Set(repeated.flat());
  // A lone page-number footer cannot satisfy the repeated-decoration test.
  // Require all three independent signals: bottom-page placement, visibly
  // smaller typography, and an explicit page-number suffix.
  for (const line of lines) {
    if (line.y <= line.pageHeight * 0.08
      && line.size > 0
      && line.size <= medianSize * 0.82
      && /\bpage\s+\d{1,4}\s*$/i.test(line.text.trim())) decorations.add(line);
  }
  const titleCandidates = repeated.flatMap((matches) => {
    const line = matches.find((entry) => entry.y >= entry.pageHeight * 0.9 && entry.bold && isCentered(entry));
    if (!line) return [];
    const words = line.text.trim().split(/\s+/);
    if (line.text.length > 110 || words.length < 2 || words.length > 16 || /\bpage\s+\d+\s*$/i.test(line.text) || line.text === line.text.toLocaleUpperCase()) return [];
    return [{ text: line.text.trim(), line, count: new Set(matches.map((entry) => entry.sourcePage)).size }];
  }).sort((a, b) => b.count - a.count || b.line.size - a.line.size);
  let title = titleCandidates[0];

  // Some documents print the title only once. Accept a centered, bold title at
  // the top of the first page, but only when no repeated running title exists.
  if (!title) {
    title = lines.filter((line) => line.sourcePage === 1 && line.y >= line.pageHeight * 0.9 && line.bold && isCentered(line))
      .filter((line) => {
        const words = line.text.trim().split(/\s+/);
        return line.text.length <= 110 && words.length >= 2 && words.length <= 16 && line.text !== line.text.toLocaleUpperCase();
      })
      .sort((a, b) => b.y - a.y || b.size - a.size)
      .map((line) => ({ text: line.text.trim(), line, count: 1 }))[0];
  }

  return { lines: decorations, ...(title ? { title: { text: title.text, line: title.line } } : {}) };
}

function numberedHeading(line: TextLine, medianSize: number) {
  const marker = listMarker(line);
  if (marker?.kind !== "ordered") return false;
  const title = line.text.slice(marker.text.length).trim();
  return title.length <= 90 && title.split(/\s+/).length <= 12 && line.size >= medianSize * 1.3;
}

function collectBlocksWithHeadings(lines: TextLine[], medianSize: number): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const pageLeft = new Map<number, number>();
  for (const line of lines) pageLeft.set(line.sourcePage, Math.min(pageLeft.get(line.sourcePage) ?? line.x, line.x));
  function isContinuation(previous: TextLine, line: TextLine, marker: ListMarker, index: number) {
    const before = lines[index - 1]?.sourcePage === line.sourcePage ? lines[index - 1] : undefined;
    const after = lines[index + 1]?.sourcePage === line.sourcePage ? lines[index + 1] : undefined;
    const gapBefore = before ? before.y - line.y - before.height : Infinity;
    const gapAfter = after ? line.y - after.y - line.height : Infinity;
    if (listMarker(line) || mainHeading(line, medianSize, gapBefore, gapAfter)) return false;
    const left = pageLeft.get(line.sourcePage) ?? line.x;
    if (line.x < left + 8 || line.x > marker.indent + 100 || line.text.length >= 300) return false;
    if (line.y <= line.pageHeight * 0.07) return false;
    if (line.sourcePage !== previous.sourcePage) return Math.abs(line.x - (marker.indent + 10)) <= 48;
    const gap = previous.y - line.y - previous.height;
    return gap <= Math.max(previous.height * 0.8, 8);
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i]; const previous = lines[i - 1]?.sourcePage === line.sourcePage ? lines[i - 1] : undefined;
    const next = lines[i + 1]?.sourcePage === line.sourcePage ? lines[i + 1] : undefined;
    const gapBefore = previous ? previous.y - line.y - previous.height : Infinity;
    const gapAfter = next ? line.y - next.y - line.height : Infinity;
    if (numberedHeading(line, medianSize)) {
      blocks.push({ node: {}, sourcePages: [line.sourcePage], heading: { text: line.text, level: 3 } }); i++; continue;
    }
    if (mainHeading(line, medianSize, gapBefore, gapAfter)) {
      blocks.push({ node: {}, sourcePages: [line.sourcePage], heading: { text: line.text, level: line.size >= medianSize * 1.65 ? 2 : 3 } }); i++; continue;
    }
    if (isStandaloneBoldLabel(line, gapBefore, gapAfter, medianSize)) {
      const content = line.runs.map((run) => ({ type: "text", text: run.text, ...(run.marks?.length ? { marks: run.marks } : {}) }));
      blocks.push({ node: { type: "paragraph", content }, sourcePages: [line.sourcePage] }); i++; continue;
    }
    const marker = listMarker(line);
    if (marker) {
      const entries: ListEntry[] = [{ marker, lines: [line] }];
      let previousLine = line;
      while (i + 1 < lines.length) {
        const following = lines[i + 1]!;
        const followingMarker = listMarker(following);
        if (followingMarker) {
          if (numberedHeading(following, medianSize)) break;
          const baseIndent = entries[0]!.marker.indent;
          if (followingMarker.kind !== marker.kind && followingMarker.indent <= baseIndent + 8) break;
          entries.push({ marker: followingMarker, lines: [following] });
          previousLine = following;
          i++;
          continue;
        }
        if (!isContinuation(previousLine, following, marker, i + 1)) break;
        entries.at(-1)!.lines.push(following);
        previousLine = following;
        i++;
      }
      const collected = entries.flatMap((entry) => entry.lines);
      blocks.push({ node: listNode(entries), sourcePages: [...new Set(collected.map((entry) => entry.sourcePage))] }); i++; continue;
    }
    const paragraph = [line];
    while (i + 1 < lines.length) {
      const current = lines[i]; const following = lines[i + 1];
      const samePage = current.sourcePage === following.sourcePage;
      const gap = samePage ? current.y - following.y - current.height : 0;
      const nextLine = lines[i + 2]?.sourcePage === following.sourcePage ? lines[i + 2] : undefined;
      const nextGap = nextLine ? following.y - nextLine.y - following.height : Infinity;
      const wrappedUrl = urlLineContinues(current, following);
      if (isStandaloneUrl(following) || isStandaloneBoldLabel(following, samePage ? gap : Infinity, nextGap, medianSize)
        || startsInstruction(following) || mainHeading(following, medianSize, samePage ? gap : Infinity, nextGap) || listMarker(following)
        || isStandaloneUrl(current) && !wrappedUrl
        || samePage && !wrappedUrl && gap > Math.max(current.height * 0.55, 6)) break;
      paragraph.push(following); i++;
    }
    const runs: LineRun[] = [];
    paragraph.forEach((entry) => appendLineRuns(runs, entry.runs));
    const content = runs.map((run) => ({ type: "text", text: run.text, ...(run.marks?.length ? { marks: run.marks } : {}) }));
    const paragraphSize = paragraph.map((entry) => entry.size).sort((a, b) => a - b)[Math.floor(paragraph.length / 2)] ?? medianSize;
    const smallText = medianSize >= 10 && paragraphSize < medianSize * 0.82;
    blocks.push({ node: { type: "paragraph", ...(smallText ? { attrs: { textSize: "small" } } : {}), content }, sourcePages: [...new Set(paragraph.map((entry) => entry.sourcePage))] });
    i++;
  }
  return blocks;
}

function sectionPages(blocks: ParsedBlock[], pageWarnings: Map<number, string[]>, documentTitle?: string) {
  const sections: PdfImportAnalysis["pages"] = [];
  let title = documentTitle ?? "";
  let body: Array<Record<string, unknown>> = [];
  let sourcePages = new Set<number>();
  function flush() {
    if (!title && !body.length) return;
    const displayTitle = title || (sections.length ? `Imported Section ${sections.length + 1}` : "Imported material");
    const warnings = [...new Set([...sourcePages].flatMap((page) => pageWarnings.get(page) ?? []))];
    if (!documentTitle && !sections.length) warnings.push("A document title could not be identified confidently; review or rename the proposed page title.");
    if (!body.length) warnings.push("This detected section has a title but no body text; add content before publishing.");
    sections.push({ id: crypto.randomUUID(), title: displayTitle, sourcePages: [...sourcePages].sort((a, b) => a - b), content: { type: "doc", content: body }, warnings, needsReview: warnings.length > 0 });
    title = ""; body = []; sourcePages = new Set();
  }
  for (const block of blocks) {
    if (block.heading?.level === 2) {
      if (documentTitle && !body.length && !sourcePages.size && !sections.length) body.push({ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: block.heading.text }] });
      else { flush(); title = block.heading.text; }
    }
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
      const pageHeight = (page.view[3] ?? 792) - (page.view[1] ?? 0);
      const pageWidth = (page.view[2] ?? 612) - (page.view[0] ?? 0);
      const pageLines = linesFromItems(items, textContent.styles as Record<string, { fontFamily?: string }>, fontNames, annotations as PdfAnnotation[], pageNumber, pageHeight, pageWidth);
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
    const pageDecorations = detectPageDecorations(allLines, medianSize);
    const importLines = allLines.filter((line) => !pageDecorations.lines.has(line) && line !== pageDecorations.title?.line);
    const blocks = collectBlocksWithHeadings(importLines, medianSize);
    const pages = sectionPages(blocks, pageWarnings, pageDecorations.title?.text);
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
