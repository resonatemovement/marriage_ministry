import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { extractSessionMaterialPdf } from "@/features/session-builder/pdf-import/extract";
import { buildSessionMaterialsPdf } from "./pdf";

function collectNodes(value: unknown, predicate: (node: Record<string, unknown>) => boolean): Array<Record<string, unknown>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const node = value as Record<string, unknown>;
  return [...(predicate(node) ? [node] : []), ...(Array.isArray(node.content) ? node.content.flatMap((child) => collectNodes(child, predicate)) : [])];
}

function textOf(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as Record<string, unknown>;
  return (node.type === "text" && typeof node.text === "string" ? node.text : "")
    + (Array.isArray(node.content) ? node.content.map(textOf).join("") : "");
}

function decodedPdfText(pdf: Buffer) {
  return [...pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap(([, stream]) => {
    try { return [...inflateSync(Buffer.from(stream, "latin1")).toString("latin1").matchAll(/<([0-9a-f]+)>/gi)].map(([, text]) => Buffer.from(text, "hex").toString("latin1")); }
    catch { return []; }
  }).join("");
}

describe("PDF Import to exported document formatting parity", () => {
  it.skipIf(!process.env.PDF_IMPORT_GOOD_NEWS_FILE)("renders the exact Good News handout's converted TipTap pages through the shared PDF formatter", async () => {
    const path = process.env.PDF_IMPORT_GOOD_NEWS_FILE;
    if (!path) return;
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await readFile(path)));
    const allText = analysis.pages.map((page) => textOf(page.content)).join("\n");
    expect(analysis.pageCount).toBe(2);
    expect(allText).toContain("Further Reading");

    const marriageBook = collectNodes({ type: "doc", content: analysis.pages.map((page) => page.content) }, (node) => node.type === "text" && node.text === "The Meaning of Marriage");
    expect(marriageBook).toHaveLength(1);
    expect(marriageBook[0]?.marks).toEqual(expect.arrayContaining([expect.objectContaining({ type: "bold" })]));

    const { bytes } = await buildSessionMaterialsPdf("Good News of the Gospel for Marriage", analysis.pages.map((page, position) => ({
      id: `good-news-page-${position + 1}`, position, blockType: "rich_text" as const,
      title: page.title, richTextContent: page.content,
      url: null, description: null, resourceId: null, resourceVersionId: null,
      resourceCategory: null, image: null, imageWidth: null, imageHeight: null,
    })), "https://app.example");
    const pdfText = decodedPdfText(bytes);
    for (const expected of ["Good News of the Gospel for Marriage", "Further Reading", "The Meaning of Marriage", "Sacred Marriage", "A Lifelong Love", "You and Me Forever", "Gospel-Centered Marriage", "This Momentary Marriage", "Love-ology"]) {
      expect(pdfText).toContain(expected);
    }
  });
});
