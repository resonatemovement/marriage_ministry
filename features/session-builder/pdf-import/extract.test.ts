import PDFDocument from "pdfkit";
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { extractSessionMaterialPdf, normalizePdfGlyphs, safePdfLink } from "./extract";
import { pdfImportCauseCode } from "./errors";
import { combineImportedPages, isValidImportedSplit, normalizedPdfText, splitImportedPage, validImportedSplitPoints } from "./model";
import { createPdfImportReviewHistory, pdfImportReviewReducer, type PdfImportReviewState } from "./review-history";
import type { ImportedPdfPage } from "./types";
import { sessionMaterialPagesFromPdfImport } from "../editor-model";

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

async function createParagraphPdf() {
  const document = new PDFDocument({ size: "LETTER", margin: 40 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica-Bold").fontSize(18).text("External Resources", 56, 60);
  document.font("Helvetica").fontSize(12)
    .text("The first physical line continues", 56, 100)
    .text("as the same paragraph with punctuation,", 56, 114);
  document.font("Helvetica-Bold").fontSize(12).text("bold text", 56, 128);
  document.font("Helvetica").fontSize(12).text("and a safe link.", 110, 128, { link: "https://example.com/resource" });
  document.moveDown();
  document.font("Helvetica").fontSize(12).text("This is a distinct paragraph.", 56, 178);
  document.font("Helvetica").fontSize(7).text("This short disclaimer is intentionally", 56, 225)
    .text("small and must remain one paragraph.", 56, 233);
  document.end();
  return new Uint8Array(await finished);
}

async function createBoldHeadingRegressionPdf() {
  const document = new PDFDocument({ size: "LETTER", margin: 40 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica").fontSize(12).text("This paragraph begins with a normal sentence and", 56, 80);
  document.text("continues on its next physical line without a paragraph break.", 56, 94);
  document.font("Helvetica-Bold").text("FIRST, listen to the sermon and take notes.", 56, 125);
  document.text("SECOND, read over the questions and mark topics to discuss.", 56, 155);
  document.font("Helvetica-Bold").text("https://tinyurl.com/ResonateMarriageSermon", 56, 195);
  document.font("Helvetica");
  document.text("This paragraph opens with ", 56, 235, { continued: true });
  document.font("Helvetica-Bold").text("a bold phrase", { continued: true });
  document.font("Helvetica").text(" and closes in the same paragraph.");
  document.font("Helvetica-Bold").fontSize(20).text("Actual Section Heading", 56, 300);
  document.font("Helvetica").fontSize(12).text("The section body follows the real heading.", 56, 335);
  document.font("Helvetica-Bold").fontSize(16).text("Subsection Heading", 56, 375);
  document.font("Helvetica").fontSize(12).text("The subsection body follows its heading.", 56, 400);
  document.end();
  return new Uint8Array(await finished);
}

async function createParagraphBoundaryPdf() {
  const document = new PDFDocument({ size: "LETTER", margin: 40 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica-Oblique").fontSize(12).text("An introductory paragraph ends before the next section.", 56, 100);
  document.font("Helvetica-Bold").fontSize(12).text("Next Steps:", 56, 116);
  document.font("Helvetica").fontSize(12).text("FIRST, listen to this instruction.", 56, 132);
  document.text("Listen to the sermon at", 56, 170);
  document.font("Helvetica-Bold").text("https://example.com/sermon", 56, 190, { link: "https://example.com/sermon" });
  document.font("Helvetica").text("As you listen, take notes.", 56, 210);
  document.font("Helvetica-Bold").fontSize(20).text("Real Section Heading", 56, 260);
  document.font("Helvetica").fontSize(12).text("The section body follows.", 56, 290);
  document.end();
  return new Uint8Array(await finished);
}

async function createDecoratedResourcesPdf(options: { title?: string; pages?: number } = {}) {
  const document = new PDFDocument({ size: "LETTER", margin: 10 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  const title = options.title === undefined ? "Praying Together as a Couple" : options.title;
  for (let page = 1; page <= (options.pages ?? 3); page++) {
    if (page > 1) document.addPage();
    if (title) {
      document.font("Helvetica-Bold").fontSize(14);
      document.text(title, (612 - document.widthOfString(title)) / 2 + (page === 2 ? 4 : 0), 38);
    }
    document.font("Helvetica").fontSize(8).text(`DEE & MIKE MURPHY RELATIONAL ARTS COUNSELING PAGE ${page + 8}`, 72, 738);
    if (page === 1) {
      document.font("Helvetica-Bold").fontSize(12).text("Benefits:", 72, 100);
      document.font("Helvetica").fontSize(12).text("• Couples who pray together grow in unity.", 72, 120);
      document.font("Helvetica-Bold").fontSize(13).text("Common excuses couples use who do not pray together regularly:", 72, 170);
      document.font("Helvetica").fontSize(12).text("This exact sentence legitimately repeats in the article.", 72, 210);
    } else if (page === 2) {
      document.font("Helvetica").fontSize(12).text("This exact sentence legitimately repeats in the article.", 72, 210);
      document.font("Helvetica-Bold").fontSize(12).text("More resources:", 72, 280);
      document.font("Helvetica").fontSize(12).text("•", 72, 300);
      document.text("https://www.focusonthefamily.ca/content/praying-for-your-spouse-the-good-the-bad-and-", 90, 300);
      document.text("the-barriers", 90, 315);
      document.text("•", 72, 340);
      document.text("https://www.focusonthefamily.ca/content/when-married-couples-pray", 90, 340);
      document.text("•", 72, 360);
      document.text("https://marriageaftergod.com/marriage-prayers/", 90, 360);
      document.font("Helvetica").fontSize(7).text("This link to external marriage resources has been found to be helpful and gospel centered, however, Resonate Marriage Ministry is not responsible for, nor controls the external content.", 72, 390);
    }
  }
  document.end();
  return new Uint8Array(await finished);
}

async function createSinglePageFooterPdf() {
  const document = new PDFDocument({ size: "LETTER", margin: 40 });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.font("Helvetica").fontSize(12).text("The source paragraph is preserved.", 72, 100);
  document.text("Please review PAGE 4 before the next meeting.", 72, 700);
  document.fontSize(8).text("GENERIC RESEARCH MATERIAL PAGE 4", 72, 738);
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
  it("maps only the confirmed Wingdings smiley glyph and leaves ambiguous private-use glyphs unchanged", () => {
    expect(normalizePdfGlyphs("\uF04A", "ABCDEE+Wingdings-Regular")).toBe("☺");
    expect(normalizePdfGlyphs("\uF04B", "Wingdings-Regular")).toBe("\uF04B");
    expect(normalizePdfGlyphs("\uF04A", "GillSansMT")).toBe("\uF04A");
  });

  it("joins wrapped prose into natural paragraphs, preserves real gaps and marks, and identifies confidently small text", async () => {
    const analysis = await extractSessionMaterialPdf(await createParagraphPdf());
    const paragraphs = analysis.pages.flatMap((page) => nodesOfType(page.content, "paragraph"));
    const main = paragraphs.find((paragraph) => nodeText(paragraph).startsWith("The first physical line"));
    const disclaimer = paragraphs.find((paragraph) => nodeText(paragraph).startsWith("This short disclaimer"));
    expect(nodeText(main)).toBe("The first physical line continues as the same paragraph with punctuation, bold text and a safe link.");
    expect(nodesOfType(main, "hardBreak")).toHaveLength(0);
    const mainTextNodes = nodesOfType(main, "text");
    expect(mainTextNodes.some((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
    expect(mainTextNodes.some((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "link"))).toBe(true);
    expect(paragraphs.map(nodeText)).toContain("This is a distinct paragraph.");
    expect(nodeText(disclaimer)).toBe("This short disclaimer is intentionally small and must remain one paragraph.");
    expect(disclaimer?.attrs).toEqual({ textSize: "small" });
  });

  it("keeps bold instructions and URLs as body content while preserving genuine heading structure", async () => {
    const analysis = await extractSessionMaterialPdf(await createBoldHeadingRegressionPdf());
    const body = analysis.pages.flatMap((page) => nodesOfType(page.content, "paragraph"));
    const headings = analysis.pages.flatMap((page) => nodesOfType(page.content, "heading"));
    const reconstructed = body.map(nodeText);
    expect(reconstructed).toContain("This paragraph begins with a normal sentence and continues on its next physical line without a paragraph break.");
    expect(reconstructed).toContain("FIRST, listen to the sermon and take notes.");
    expect(reconstructed).toContain("SECOND, read over the questions and mark topics to discuss.");
    expect(reconstructed).toContain("https://tinyurl.com/ResonateMarriageSermon");
    expect(analysis.pages.map((page) => page.title)).toContain("Actual Section Heading");
    expect(headings.map(nodeText)).toContain("Subsection Heading");
    expect(headings.map(nodeText)).not.toContain("https://tinyurl.com/ResonateMarriageSermon");
    expect(headings.map(nodeText)).not.toContain("FIRST, listen to the sermon and take notes.");
    expect(headings.map(nodeText)).not.toContain("SECOND, read over the questions and mark topics to discuss.");
    for (const phrase of ["FIRST, listen to the sermon and take notes.", "SECOND, read over the questions and mark topics to discuss.", "https://tinyurl.com/ResonateMarriageSermon"]) {
      const marked = analysis.pages.flatMap((page) => nodesOfType(page.content, "text")).find((node) => node.text === phrase);
      expect(marked?.marks).toEqual(expect.arrayContaining([expect.objectContaining({ type: "bold" })]));
    }
    const mixedParagraph = body.find((paragraph) => nodeText(paragraph).includes("This paragraph opens with"));
    expect(nodeText(mixedParagraph)).toBe("This paragraph opens with a bold phrase and closes in the same paragraph.");
    expect(nodesOfType(mixedParagraph, "text").some((node) => (node.marks as Array<{type:string}> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
  });

  it("uses spacing and typography changes to separate bold labels and standalone URLs without heading body text", async () => {
    const analysis = await extractSessionMaterialPdf(await createParagraphBoundaryPdf());
    const paragraphs = analysis.pages.flatMap((page) => nodesOfType(page.content, "paragraph"));
    const paragraphText = paragraphs.map(nodeText);
    const headings = analysis.pages.flatMap((page) => nodesOfType(page.content, "heading"));

    expect(paragraphText).toContain("An introductory paragraph ends before the next section.");
    expect(paragraphText).toContain("Next Steps:");
    expect(paragraphText).toContain("FIRST, listen to this instruction.");
    expect(paragraphText).toContain("Listen to the sermon at");
    expect(paragraphText).toContain("https://example.com/sermon");
    expect(paragraphText).toContain("As you listen, take notes.");
    expect(analysis.pages.map((page) => page.title)).toContain("Real Section Heading");
    expect(headings.map(nodeText)).not.toContain("Next Steps:");
    expect(headings.map(nodeText)).not.toContain("FIRST, listen to this instruction.");

    const label = paragraphs.find((paragraph) => nodeText(paragraph) === "Next Steps:");
    expect(label?.type).toBe("paragraph");
    expect(label?.attrs).toBeUndefined();
    expect(nodesOfType(label, "text").filter((node) => String(node.text ?? "").trim()).every((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);

    const url = paragraphs.find((paragraph) => nodeText(paragraph) === "https://example.com/sermon");
    const urlText = nodesOfType(url, "text");
    expect(urlText.some((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
    expect(urlText.some((node) => (node.marks as Array<{ type: string; attrs?: { href?: string } }> | undefined)?.some((mark) => mark.type === "link" && mark.attrs?.href === "https://example.com/sermon"))).toBe(true);
  });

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

  it("uses a repeated centered title, removes recurring page decorations, and retains article content", async () => {
    const analysis = await extractSessionMaterialPdf(await createDecoratedResourcesPdf());
    expect(analysis.pageCount).toBe(3);
    expect(analysis.pages[0]?.title).toBe("Praying Together as a Couple");
    const imported = JSON.stringify(analysis.pages.map((page) => page.content));
    expect(imported).not.toContain("DEE & MIKE MURPHY");
    expect(imported).not.toMatch(/PAGE\s+\d+/i);
    expect(imported).not.toContain("Praying Together as a Couple");
    expect(imported).toContain("Benefits:");
    expect(imported).toContain("Common excuses couples use who do not pray together regularly:");
    expect(imported.match(/This exact sentence legitimately repeats in the article\./g)).toHaveLength(2);
  });

  it("removes a recognizable single-page footer using position, small type, and page-number evidence", async () => {
    const analysis = await extractSessionMaterialPdf(await createSinglePageFooterPdf());
    const content = JSON.stringify(analysis.pages);
    expect(content).toContain("The source paragraph is preserved.");
    expect(content).toContain("Please review PAGE 4 before the next meeting.");
    expect(content).not.toContain("GENERIC RESEARCH MATERIAL PAGE 4");
  });

  it.skipIf(!process.env.PDF_IMPORT_SESSION_OVERVIEW_FILE)("removes the supplied Session 1 Overview footer without saving or changing the source PDF", async () => {
    const path = process.env.PDF_IMPORT_SESSION_OVERVIEW_FILE;
    if (!path) return;
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await readFile(path)));
    expect(analysis.pageCount).toBe(1);
    const text = analysis.pages.flatMap((page) => nodesOfType(page.content, "text")).map((node) => String(node.text ?? "")).join(" ");
    expect(text).not.toMatch(/DEE\s+.*MIKE\s+MURPHY.*PAGE\s+4/i);
    expect(text.length).toBeGreaterThan(0);
  });

  it.skipIf(!process.env.PDF_IMPORT_PRAYING_TOGETHER_FILE)("does not offer a title-only split in Praying Together as a Couple", async () => {
    const path = process.env.PDF_IMPORT_PRAYING_TOGETHER_FILE;
    if (!path) return;
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await readFile(path)));
    const page = analysis.pages[0];
    expect(page).toBeDefined();
    const blocks = page!.content.content as Array<Record<string, unknown>>;
    const benefitsIndex = blocks.findIndex((block) => nodeText(block) === "Benefits:");
    expect(benefitsIndex).toBeGreaterThanOrEqual(0);
    expect(isValidImportedSplit(page!, benefitsIndex + 1)).toBe(false);
    expect(splitImportedPage(page!, benefitsIndex + 1)).toBeNull();
    expect(validImportedSplitPoints(page!).length).toBeGreaterThan(0);
  });

  it("converts bullet items and joins wrapped resource URLs without spaces", async () => {
    const analysis = await extractSessionMaterialPdf(await createDecoratedResourcesPdf());
    const content = JSON.stringify(analysis.pages);
    const urls = [
      "https://www.focusonthefamily.ca/content/praying-for-your-spouse-the-good-the-bad-and-the-barriers",
      "https://www.focusonthefamily.ca/content/when-married-couples-pray",
      "https://marriageaftergod.com/marriage-prayers/",
    ];
    const lists = analysis.pages.flatMap((page) => nodesOfType(page.content, "bulletList"));
    const resourceList = lists.find((list) => JSON.stringify(list).includes("focusonthefamily.ca"));
    const resourceItems = (resourceList?.content as unknown[]).map(nodeText);
    expect(resourceItems).toEqual(urls);
    for (const url of urls) expect(resourceItems.join(" ")).toContain(url);
    expect(content).not.toContain("•");
    expect(content).toContain("This link to external marriage resources has been found to be helpful");
  });

  it("keeps an editable fallback title and review warning when title detection is uncertain", async () => {
    const analysis = await extractSessionMaterialPdf(await createDecoratedResourcesPdf({ title: "", pages: 1 }));
    expect(analysis.pages[0]?.title).toBe("Imported material");
    expect(analysis.pages[0]?.warnings).toContain("A document title could not be identified confidently; review or rename the proposed page title.");
  });

  it.skipIf(!process.env.PDF_IMPORT_EXACT_FILE)("verifies the supplied couple prayer PDF without saving it", async () => {
    const path = process.env.PDF_IMPORT_EXACT_FILE;
    if (!path) return;
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await readFile(path)));
    expect(analysis.pageCount).toBe(3);
    expect(analysis.pages).toHaveLength(1);
    expect(analysis.pages[0]?.title).toBe("Praying Together as a Couple");
    expect(analysis.pages[0]?.sourcePages).toEqual([1, 2, 3]);
    const content = JSON.stringify(analysis.pages);
    const editableBody = JSON.stringify(analysis.pages.map((page) => page.content));
    expect(content).not.toContain("DEE & MIKE MURPHY");
    expect(content).not.toMatch(/PAGE\s+\d+/i);
    expect(editableBody).not.toContain("Praying Together as a Couple");
    expect(content).toContain("Benefits:");
    expect(content).toContain("Common excuses couples use who do not pray together regularly:");
    expect(content).toContain("This link to external marriage resources has been found to be helpful");
    expect(content).toContain("https://www.focusonthefamily.ca/content/praying-for-your-spouse-the-good-the-bad-and-the-barriers");
    expect(content).toContain("https://www.focusonthefamily.ca/content/when-married-couples-pray");
    expect(content).toContain("https://marriageaftergod.com/marriage-prayers/");
    expect(content).not.toContain("\uF0B7");
    expect(content).not.toContain("\u25A1");
    const extractedText = nodesOfType(analysis.pages[0]?.content, "text").map((node) => String(node.text ?? "")).join(" ");
    expect(extractedText).toContain("careful of the increased intimacy");
    expect(extractedText).toMatch(/careful of the increased intimacy\s+☺/);
    const paragraphs = nodesOfType(analysis.pages[0]?.content, "paragraph");
    const disclaimer = paragraphs.find((paragraph) => nodeText(paragraph).startsWith("This link to external marriage resources"));
    expect(paragraphs.filter((paragraph) => nodeText(paragraph).startsWith("This link to external marriage resources"))).toHaveLength(1);
    expect(nodeText(disclaimer)).toBe("This link to external marriage resources has been found to be helpful and gospel centered, however, Resonate Marriage Ministry is not responsible for, nor controls the external content. These links and any of their external links do not constitute a blanket endorsement for either the individuals, or their organizations, or other referenced works.");
    expect(nodesOfType(disclaimer, "hardBreak")).toHaveLength(0);
    expect(disclaimer?.attrs).toEqual({ textSize: "small" });
    const lists = analysis.pages.flatMap((page) => nodesOfType(page.content, "bulletList"));
    const benefits = lists.find((list) => nodeText(list).startsWith("Studies show that praying together daily"));
    expect((benefits?.content as unknown[]).map(nodeText)).toHaveLength(5);
    const resources = lists.find((list) => nodeText(list).startsWith("https://www.focusonthefamily.ca/content/praying-for-your-spouse"));
    expect((resources?.content as unknown[]).map(nodeText)).toEqual([
      "https://www.focusonthefamily.ca/content/praying-for-your-spouse-the-good-the-bad-and-the-barriers",
      "https://www.focusonthefamily.ca/content/when-married-couples-pray",
      "https://marriageaftergod.com/marriage-prayers/",
    ]);
  });

  it.skipIf(!process.env.PDF_IMPORT_GOSPEL_MARRIAGE_FILE)("preserves paragraph and emphasis structure in the supplied Gospel Marriage handout without importing it", async () => {
    const path = process.env.PDF_IMPORT_GOSPEL_MARRIAGE_FILE;
    if (!path) return;
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await readFile(path)));
    expect(analysis.pageCount).toBe(2);
    expect(analysis.pages[0]?.title).toBe("Marriage: A Gospel Re-Enactment");
    const paragraphs = analysis.pages.flatMap((page) => nodesOfType(page.content, "paragraph"));
    const paragraphText = paragraphs.map(nodeText);
    const headings = analysis.pages.flatMap((page) => nodesOfType(page.content, "heading"));
    const headingText = headings.map(nodeText);
    expect(paragraphText).toContain("What To Do:");
    expect(paragraphText).toContain("https://tinyurl.com/ResonateMarriageSermon");
    expect(paragraphText).toContain("As you listen, take some notes. You can listen with your partner or individually.");
    expect(paragraphText.filter((text) => text === "What To Do:")).toHaveLength(1);
    expect(paragraphText.filter((text) => text === "https://tinyurl.com/ResonateMarriageSermon")).toHaveLength(1);
    expect(paragraphText.filter((text) => text.startsWith("As you listen")).length).toBe(1);
    expect(paragraphText.find((text) => text.includes("https://tinyurl.com/ResonateMarriageSermon"))).not.toContain("As you listen");
    expect(paragraphText.find((text) => text.includes("As you listen"))).not.toContain("https://tinyurl.com/ResonateMarriageSermon");
    for (const instruction of ["FIRST", "SECOND", "THIRD", "LAST"]) {
      expect(paragraphText.some((text) => text.startsWith(`${instruction},`))).toBe(true);
      expect(headingText.some((text) => text.startsWith(`${instruction},`))).toBe(false);
    }
    expect(headingText).toContain("Questions for Reflection/Discussion");
    expect(headingText.some((text) => text.includes("tinyurl.com"))).toBe(false);
    const urlParagraph = paragraphs.find((paragraph) => nodeText(paragraph).includes("https://tinyurl.com/ResonateMarriageSermon"));
    expect(nodeText(urlParagraph)).toBe("https://tinyurl.com/ResonateMarriageSermon");
    expect(nodesOfType(urlParagraph, "text").some((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
    const introductory = paragraphs.find((paragraph) => nodeText(paragraph).startsWith("This study guide"));
    expect(nodeText(introductory)).toBe("This study guide is an essential part of your pre-engagement/pre-marital process. Please follow the instructions carefully, and be sure to ask your Lay Counselor Couple if you have any questions!");
    expect(nodesOfType(introductory, "text").filter((node) => String(node.text ?? "").trim()).every((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "italic"))).toBe(true);
    const whatToDo = paragraphs.find((paragraph) => nodeText(paragraph) === "What To Do:");
    expect(whatToDo?.type).toBe("paragraph");
    expect(headingText).not.toContain("What To Do:");
    expect(nodesOfType(whatToDo, "text").filter((node) => String(node.text ?? "").trim()).every((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
    const instructionParagraph = paragraphs.find((paragraph) => nodeText(paragraph).startsWith("SECOND,"));
    expect(nodesOfType(instructionParagraph, "text").some((node) => (node.marks as Array<{ type: string }> | undefined)?.some((mark) => mark.type === "bold"))).toBe(true);
    for (const instruction of ["FIRST", "SECOND", "THIRD", "LAST"]) {
      const paragraph = paragraphs.find((entry) => nodeText(entry).startsWith(`${instruction},`));
      expect(paragraph?.type).toBe("paragraph");
      expect(paragraph?.attrs).toBeUndefined();
      expect(nodesOfType(paragraph, "text").find((node) => new RegExp(`^${instruction},?$`).test(String(node.text ?? "")))?.marks).toEqual(expect.arrayContaining([expect.objectContaining({ type: "bold" })]));
    }
    expect(nodesOfType(analysis.pages[0]?.content, "bulletList").length).toBeGreaterThan(0);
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

  it("rejects split points that leave either side empty or with headings alone", () => {
    const titleOnlyThenBody: ImportedPdfPage = { ...page, content: { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Document title" }] },
      { type: "paragraph", content: [{ type: "text", text: "A useful short prompt." }] },
    ] } };
    const headingOnlyThenBody: ImportedPdfPage = { ...titleOnlyThenBody, content: { type: "doc", content: [
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Topic heading" }] },
      { type: "paragraph", content: [{ type: "text", text: "A useful short prompt." }] },
      { type: "paragraph", content: [{ type: "text", text: "Another complete prompt." }] },
    ] } };
    expect(isValidImportedSplit(titleOnlyThenBody, 1)).toBe(false);
    expect(splitImportedPage(titleOnlyThenBody, 1)).toBeNull();
    expect(isValidImportedSplit(headingOnlyThenBody, 1)).toBe(false);
    expect(splitImportedPage(headingOnlyThenBody, 1)).toBeNull();
    expect(splitImportedPage(headingOnlyThenBody, 2)).not.toBeNull();
    expect(splitImportedPage(headingOnlyThenBody, 3)).toBeNull();
  });

  it("allows short substantive paragraphs and complete list-bearing sections while excluding heading-only boundaries", () => {
    const contentPage: ImportedPdfPage = { ...page, content: { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Opening" }] },
      { type: "paragraph", content: [{ type: "text", text: "Ask: How are you?" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Listen" }] }] }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Practice" }] },
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Take turns" }] }] }] },
    ] } };
    expect(validImportedSplitPoints(contentPage)).toEqual([2, 3, 4]);
    expect(splitImportedPage(contentPage, 2)).not.toBeNull();
    expect(splitImportedPage(contentPage, 3)).not.toBeNull();
    expect(splitImportedPage(contentPage, 4)).not.toBeNull();
    expect(splitImportedPage(contentPage, 5)).toBeNull();
  });

  it("does not turn an automatically generated continuation title into document content when recombining", () => {
    const split = splitImportedPage(page, 1)!;
    const combined = combineImportedPages(split[0], split[1]);
    expect(combined.content.content).toEqual(page.content.content);
    expect(JSON.stringify(combined.content)).not.toContain("continued");
  });

  it("preserves a genuine title containing the word continued when combining authored sections", () => {
    const authored = { ...page, id: "next", title: "Session Notes (continued)" };
    const combined = combineImportedPages(page, authored);
    expect(JSON.stringify(combined.content)).toContain("Session Notes (continued)");
  });

  it("normalizes extraction whitespace without changing authored words", () => {
    expect(normalizedPdfText("  Words\u00a0   stay intact.  ")).toBe("Words stay intact.");
  });
});

describe("PDF import review undo and redo", () => {
  const makeState = (pages: ImportedPdfPage[], selectedId = pages[0]?.id ?? null): PdfImportReviewState => ({ pages, selectedId, splitAfter: "" });
  const pageA: ImportedPdfPage = { id: "a", title: "First", sourcePages: [1], content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }, { type: "paragraph", content: [{ type: "text", text: "Two" }] }] }, warnings: [], needsReview: false };
  const pageB: ImportedPdfPage = { ...pageA, id: "b", title: "Second", sourcePages: [2] };

  it("undoes and redoes a split while restoring the selected section", () => {
    const initial = makeState([pageA]);
    const split = splitImportedPage(pageA, 1)!;
    let state = createPdfImportReviewHistory(initial);
    state = pdfImportReviewReducer(state, { type: "change", next: makeState(split, split[1].id) });
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(state.present).toEqual(initial);
    expect(state.future).toHaveLength(1);
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(state.present).toEqual(makeState(split, split[1].id));
  });

  it("defaults every final reviewed page to included after split, combine, reorder, undo, and redo", () => {
    const initial = makeState([pageA, pageB]);
    const split = splitImportedPage(pageA, 1)!;
    let state = createPdfImportReviewHistory(initial);
    state = pdfImportReviewReducer(state, { type: "change", next: makeState([...split, pageB], split[1]!.id) });
    state = pdfImportReviewReducer(state, { type: "undo" });
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(sessionMaterialPagesFromPdfImport(state.present.pages).map((page) => page.isRecommended)).toEqual([true, true, true]);

    const combined = combineImportedPages(split[0]!, split[1]!);
    state = pdfImportReviewReducer(state, { type: "change", next: makeState([pageB, combined], combined.id) });
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(sessionMaterialPagesFromPdfImport(state.present.pages).map((page) => page.isRecommended)).toEqual([true, true, true]);
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(sessionMaterialPagesFromPdfImport(state.present.pages).map((page) => page.isRecommended)).toEqual([true, true]);
  });

  it("supports consecutive reorder and combine operations with multiple undo and redo steps", () => {
    let state = createPdfImportReviewHistory(makeState([pageA, pageB]));
    state = pdfImportReviewReducer(state, { type: "change", next: makeState([pageB, pageA], "a") });
    const combined = combineImportedPages(pageA, pageB);
    state = pdfImportReviewReducer(state, { type: "change", next: makeState([combined]) });
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(state.present.pages.map((page) => page.id)).toEqual(["b", "a"]);
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(state.present.pages.map((page) => page.id)).toEqual(["a", "b"]);
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(state.present.pages.map((page) => page.id)).toEqual(["b", "a"]);
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(state.present.pages).toHaveLength(1);
    expect(state.present.pages[0]?.content.content).toEqual(combined.content.content);
  });

  it("undoes a rename as one operation and clears redo after a new edit", () => {
    const initial = makeState([pageA]);
    let state = createPdfImportReviewHistory(initial);
    state = pdfImportReviewReducer(state, { type: "edit-title", pageId: "a", title: "Renamed" });
    state = pdfImportReviewReducer(state, { type: "commit-title", previous: initial });
    expect(state.present.pages[0]?.title).toBe("Renamed");
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(state.present.pages[0]?.title).toBe("First");
    state = pdfImportReviewReducer(state, { type: "edit-title", pageId: "a", title: "New title" });
    expect(state.future).toHaveLength(0);
    state = pdfImportReviewReducer(state, { type: "redo" });
    expect(state.present.pages[0]?.title).toBe("New title");
  });

  it("supports one-section review, preserves selection on ordering changes, and clears history on close", () => {
    let state = createPdfImportReviewHistory(makeState([pageA]));
    expect(state.past).toHaveLength(0);
    state = pdfImportReviewReducer(state, { type: "change", next: { ...makeState([pageA]), splitAfter: "1" } });
    state = pdfImportReviewReducer(state, { type: "undo" });
    expect(state.present.splitAfter).toBe("");
    state = pdfImportReviewReducer(state, { type: "change", next: makeState([pageB, pageA], "a") });
    expect(state.present.selectedId).toBe("a");
    state = pdfImportReviewReducer(state, { type: "reset", next: makeState([]) });
    expect(state.past).toHaveLength(0);
    expect(state.future).toHaveLength(0);
  });
});
