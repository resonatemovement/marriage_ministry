import type { ImportedPdfPage } from "./types";

type RichNode = Record<string, unknown>;

export function normalizedPdfText(value: string) {
  return value.replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").trim();
}

export function splitImportedPage(page: ImportedPdfPage, afterParagraph: number): [ImportedPdfPage, ImportedPdfPage] | null {
  const children = Array.isArray(page.content.content) ? page.content.content as RichNode[] : [];
  if (!Number.isInteger(afterParagraph) || afterParagraph < 1 || afterParagraph >= children.length) return null;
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
