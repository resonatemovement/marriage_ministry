import PDFDocument from "pdfkit";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { extractSessionMaterialPdf, safePdfLink } from "./extract";
import { pdfImportCauseCode } from "./errors";
import { combineImportedPages, normalizedPdfText, splitImportedPage } from "./model";

async function createTextPdf() {
  const document = new PDFDocument({ margin: 56 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica-Bold").fontSize(24).text("Understanding the Problem");
  document.moveDown();
  document.font("Helvetica").fontSize(12).text("First paragraph remains in reading order.");
  document.font("Helvetica-Bold").fontSize(12).text("Important words are bold.");
  document.font("Helvetica-Oblique").fontSize(12).text("This sentence is italic.");
  document.addPage();
  document.font("Helvetica").fontSize(12).text("This topic continues on the next physical page.");
  document.moveDown();
  document.font("Helvetica-Bold").fontSize(20).text("Reflection Questions");
  document.moveDown();
  document.font("Helvetica").fontSize(12).text("What do you notice about this pattern?", { link: "https://example.com/reflection" });
  document.text("• Listen carefully");
  document.text("• Respond with kindness");
  document.moveDown();
  document.font("Helvetica-Bold").fontSize(24).text("Biblical Principles");
  document.moveDown();
  document.font("Helvetica-Oblique").fontSize(12).text("A section continues on another physical page.");
  document.end();
  return new Uint8Array(await finished);
}

async function createListPdf() {
  const document = new PDFDocument({ margin: 56 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica").fontSize(12).text("A paragraph immediately before the lists.", 56, 60);
  document.text("•", 56, 90); document.text("First bullet wraps across several visual lines", 71, 90);
  document.text("while keeping its wording, punctuation,", 71, 104);
  document.text("and order intact.", 125, 118);
  document.text("•", 56, 140); document.text("Second bullet remains a distinct item.", 71, 140);
  document.text("•", 74, 155); document.text("Nested item remains nested.", 89, 155);
  document.text("•", 56, 175); document.text("Visit ", 71, 175);
  document.font("Helvetica-Bold").text("the resource", 96, 175, { link: "https://example.com/list-item" });
  document.font("Helvetica");
  document.text("A paragraph immediately after the bullet list.", 56, 185);
  document.text("1.", 56, 215); document.text("First numbered item wraps across visual lines", 71, 215);
  document.text("without repeating its number.", 71, 229);
  document.text("2.", 56, 251); document.text("Second numbered item is separate.", 71, 251);
  document.font("Helvetica-Bold").fontSize(20).text("3. Numbered section heading", 56, 285);
  document.font("Helvetica").fontSize(12).text("The heading remains a heading, not a numbered list item.", 56, 315);
  document.end();
  return new Uint8Array(await finished);
}

async function createCrossPageListPdf() {
  const document = new PDFDocument({ margin: 56 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica").fontSize(12).text("•", 56, 690);
  document.text("This original bullet begins on page one and", 71, 690);
  document.addPage();
  document.text("continues on physical page two.", 71, 90);
  document.text("•", 56, 120); document.text("A second original bullet starts on page two.", 71, 120);
  document.end();
  return new Uint8Array(await finished);
}

function nodesOfType(value: unknown, type: string): Array<Record<string, unknown>> {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  return [...(record.type === type ? [record] : []), ...(Array.isArray(record.content) ? record.content.flatMap((child) => nodesOfType(child, type)) : [])];
}

function nodeText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  return (record.type === "text" && typeof record.text === "string" ? record.text : "")
    + (Array.isArray(record.content) ? record.content.map(nodeText).join("") : "");
}

async function createBlankPdf(pageCount: number) {
  const document = new PDFDocument();
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  for (let page = 1; page < pageCount; page++) document.addPage();
  document.end();
  return new Uint8Array(await finished);
}

async function createEncryptedPdf() {
  const document = new PDFDocument({ userPassword: "fixture-password" });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve) => document.on("end", () => resolve(Buffer.concat(chunks))));
  document.text("Encrypted fixture content"); document.end();
  return new Uint8Array(await finished);
}

describe("Session Material PDF extraction", () => {
  it("classifies the bundled PDF.js worker-resolution failure without logging parser details", () => {
    expect(pdfImportCauseCode(new Error('Setting up fake worker failed: "Cannot find module \'./pdf.worker.mjs\' imported from an internal bundle".')))
      .toBe("PDFJS_WORKER_MODULE_NOT_FOUND");
    expect(pdfImportCauseCode(new Error("Setting up fake worker failed: worker initialization rejected")))
      .toBe("PDFJS_WORKER_SETUP_FAILED");
    expect(pdfImportCauseCode(new Error("PDF content parser failure"))).toBe("OTHER");
  });

  it("detects logical headings across physical pages and converts text, lists, marks, and safe links to existing ProseMirror nodes", async () => {
    const bytes = await createTextPdf();
    const analysis = await extractSessionMaterialPdf(bytes);
    expect(analysis.pageCount).toBe(2);
    expect(analysis.pages.map((page) => page.title)).toEqual(["Understanding the Problem", "Reflection Questions", "Biblical Principles"]);
    expect(analysis.pages[0]?.sourcePages).toEqual([1, 2]);
    expect(analysis.pages[2]?.sourcePages).toEqual([2]);
    const serialized = JSON.stringify(analysis.pages);
    expect(serialized).toContain("First paragraph remains in reading order.");
    expect(serialized).toContain("This topic continues on the next physical page.");
    expect(serialized).toContain("bulletList");
    expect(serialized).toContain('"type":"bold"');
    expect(serialized).toContain('"type":"italic"');
    expect(serialized).toContain("https://example.com/reflection");
    expect(analysis.pages[0]?.content).toMatchObject({ type: "doc" });
  });

  it("keeps wrapped lines in one bullet item, strips the source marker, and preserves adjacent paragraphs", async () => {
    const analysis = await extractSessionMaterialPdf(await createListPdf());
    const docs = analysis.pages.map((page) => page.content);
    const bulletLists = docs.flatMap((doc) => (doc.content as unknown[]).filter((node) => (node as { type?: string }).type === "bulletList") as Array<Record<string, unknown>>);
    const items = bulletLists.flatMap((list) => list.content as unknown[]).map(nodeText);
    expect(items).toHaveLength(3);
    expect(items[0]).toContain("First bullet wraps across several visual lines");
    expect(items[0]).toContain("wording, punctuation, and order intact.");
    expect(items[0]).not.toMatch(/^[•●▪◦*-]/);
    expect(items[1]).toContain("Second bullet remains a distinct item.");
    expect(items[1]).toContain("Nested item remains nested.");
    expect(items[2]).toBe("Visit the resource");
    expect(nodesOfType(bulletLists[0], "bulletList")).toHaveLength(2);
    const markedText = nodesOfType(bulletLists[0], "text").filter((node) => typeof node.text === "string" && node.text === "the resource");
    expect(markedText[0]?.marks).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "bold" }),
      expect.objectContaining({ type: "link", attrs: expect.objectContaining({ href: "https://example.com/list-item" }) }),
    ]));
    expect(JSON.stringify(docs)).toContain("A paragraph immediately before the lists.");
    expect(JSON.stringify(docs)).toContain("A paragraph immediately after the bullet list.");
  });

  it("joins wrapped numbered items without duplicating markers and leaves numbered headings outside the list", async () => {
    const analysis = await extractSessionMaterialPdf(await createListPdf());
    const orderedLists = analysis.pages.flatMap((page) => nodesOfType(page.content, "orderedList"));
    const items = orderedLists.flatMap((list) => list.content as unknown[]).map(nodeText);
    expect(items).toEqual([
      "First numbered item wraps across visual lines without repeating its number.",
      "Second numbered item is separate.",
    ]);
    expect(items[0]).toContain("First numbered item wraps across visual lines");
    expect(items[0]).not.toMatch(/^1[.)]/);
    expect(items[1]).toBe("Second numbered item is separate.");
    expect(JSON.stringify(analysis.pages)).toContain("3. Numbered section heading");
  });

  it("joins an unmarked continuation across a physical page boundary", async () => {
    const analysis = await extractSessionMaterialPdf(await createCrossPageListPdf());
    const lists = analysis.pages.flatMap((page) => nodesOfType(page.content, "bulletList"));
    const first = lists[0];
    expect(first?.content).toHaveLength(2);
    expect(nodeText(first?.content && (first.content as unknown[])[0])).toBe("This original bullet begins on page one and continues on physical page two.");
    expect(analysis.pages.some((page) => page.sourcePages.includes(2))).toBe(true);
  });

  it("reports scanned/image-only documents instead of importing blank content", async () => {
    const document = new PDFDocument();
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    const finished = new Promise<Buffer>((resolve) => document.on("end", () => resolve(Buffer.concat(chunks))));
    document.addPage(); document.end();
    await expect(extractSessionMaterialPdf(new Uint8Array(await finished))).rejects.toThrow("PDF_NO_EXTRACTABLE_TEXT:1");
  });

  it("rejects malformed PDFs, oversize inputs, and files exceeding the supported page count", async () => {
    await expect(extractSessionMaterialPdf(new Uint8Array([1, 2, 3]))).rejects.toThrow("INVALID_PDF");
    await expect(extractSessionMaterialPdf(new Uint8Array(15 * 1024 * 1024 + 1))).rejects.toThrow("PDF_FILE_TOO_LARGE");
    await expect(extractSessionMaterialPdf(await createBlankPdf(101))).rejects.toThrow("PDF_TOO_MANY_PAGES");
  });

  it("classifies password-protected PDFs with a safe stage and actionable error code", async () => {
    await expect(extractSessionMaterialPdf(await createEncryptedPdf())).rejects.toMatchObject({
      code: "PDF_ENCRYPTED",
      stage: "document_open",
      causeName: "PasswordException",
    });
  });

  it("keeps only safe HTTP(S) destinations from PDF link annotations", () => {
    expect(safePdfLink("https://example.com/path")).toBe("https://example.com/path");
    expect(safePdfLink("http://example.com")).toBe("http://example.com/");
    expect(safePdfLink("javascript:alert(1)")).toBeNull();
    expect(safePdfLink("file:///etc/passwd")).toBeNull();
    expect(safePdfLink(undefined)).toBeNull();
  });
});

describe("PDF import organization controls", () => {
  const page = { id: "one", title: "Section One", sourcePages: [1, 2], content: { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "One" }] }, { type: "paragraph", content: [{ type: "text", text: "Two" }] },
  ] }, warnings: [], needsReview: false };

  it("splits only at valid block boundaries and combines adjacent sections without losing content or source references", () => {
    const split = splitImportedPage(page, 1);
    expect(split?.[0].content.content).toHaveLength(1);
    expect(split?.[1].content.content).toHaveLength(1);
    expect(split?.[1].title).toBe("Section One (continued)");
    expect(splitImportedPage(page, 0)).toBeNull();
    const combined = combineImportedPages(split![0], { ...split![1], sourcePages: [2, 3], title: "Section Two" });
    const combinedContent = combined.content.content as unknown[];
    expect(combinedContent).toHaveLength(3);
    expect(combinedContent[1]).toMatchObject({ type: "heading", content: [{ type: "text", text: "Section Two" }] });
    expect(combined.sourcePages).toEqual([1, 2, 3]);
  });

  it("normalizes extraction whitespace without changing authored words", () => {
    expect(normalizedPdfText("  Words\u00a0   stay intact.  ")).toBe("Words stay intact.");
  });
});
