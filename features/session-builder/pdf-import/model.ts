import type { ImportedPdfPage } from "./types";

type RichNode = Record<string, unknown>;

function importedNodeText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as RichNode;
  if (node.type === "heading") return "";
  const ownText = node.type === "text" && typeof node.text === "string" ? node.text : "";
  const children = Array.isArray(node.content) ? node.content.map(importedNodeText).join("") : "";
  return ownText + children;
}

function isMeaningfulImportedBlock(node: RichNode) {
  return node.type !== "heading" && importedNodeText(node).trim().length > 0;
}

export function validImportedSplitPoints(page: ImportedPdfPage) {
  const children = Array.isArray(page.content.content) ? page.content.content as RichNode[] : [];
  const meaningful = children.map(isMeaningfulImportedBlock);
  const suffixCounts = Array<number>(children.length + 1).fill(0);
  for (let index = children.length - 1; index >= 0; index--) suffixCounts[index] = suffixCounts[index + 1]! + Number(meaningful[index]);
  const points: number[] = [];
  let prefixCount = 0;
  for (let after = 1; after < children.length; after++) {
    prefixCount += Number(meaningful[after - 1]);
    if (prefixCount > 0 && suffixCounts[after]! > 0) points.push(after);
  }
  return points;
}

export function isValidImportedSplit(page: ImportedPdfPage, afterBlock: number) {
  const children = Array.isArray(page.content.content) ? page.content.content as RichNode[] : [];
  if (!Number.isInteger(afterBlock) || afterBlock < 1 || afterBlock >= children.length) return false;
  return children.slice(0, afterBlock).some(isMeaningfulImportedBlock)
    && children.slice(afterBlock).some(isMeaningfulImportedBlock);
}

export function normalizedPdfText(value: string) {
  return value.replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").trim();
}

export function splitImportedPage(page: ImportedPdfPage, afterParagraph: number): [ImportedPdfPage, ImportedPdfPage] | null {
  const children = Array.isArray(page.content.content) ? page.content.content as RichNode[] : [];
  if (!Number.isInteger(afterParagraph) || afterParagraph < 1 || afterParagraph >= children.length || !isValidImportedSplit(page, afterParagraph)) return null;
  const source = page.sourcePages;
  const continuationTitle = `${page.title} (continued)`;
  return [
    { ...page, id: crypto.randomUUID(), content: { type: "doc", content: children.slice(0, afterParagraph) } },
    { ...page, id: crypto.randomUUID(), title: continuationTitle, generatedContinuationTitle: continuationTitle, sourcePages: source, content: { type: "doc", content: children.slice(afterParagraph) } },
  ];
}

export function combineImportedPages(first: ImportedPdfPage, second: ImportedPdfPage): ImportedPdfPage {
  const a = Array.isArray(first.content.content) ? first.content.content : [];
  const b = Array.isArray(second.content.content) ? second.content.content : [];
  const hasAuthoredTitle = second.title.trim() && second.title.trim() !== second.generatedContinuationTitle;
  const sectionHeading = hasAuthoredTitle ? [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: second.title.trim() }] }] : [];
  return { ...first, sourcePages: [...new Set([...first.sourcePages, ...second.sourcePages])].sort((x, y) => x - y),
    content: { type: "doc", content: [...a, ...sectionHeading, ...b] }, warnings: [...new Set([...first.warnings, ...second.warnings])], needsReview: first.needsReview || second.needsReview };
}
