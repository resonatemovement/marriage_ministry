import { describe, expect, it } from "vitest";
import { vi } from "vitest";
import { inflateSync } from "node:zlib";
import sharp from "sharp";
vi.mock("server-only", () => ({}));
import { buildCounselorMaterialPdf, buildSessionMaterialsPdf } from "./pdf";
import { isPrintableSessionMaterialPdfBlock, sessionSnapshotOrder, type SessionMaterialsPdfBlock } from "./model";

const page = (id: string, position: number, content: string): SessionMaterialsPdfBlock => ({
  id, position, blockType: "rich_text", title: id, richTextContent: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: content }] }, { type: "paragraph", content: [{ type: "text", text: `Included ${content}`, marks: [{ type: "bold" }] }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "List item" }] }] }] }] }, url: null, description: null, resourceId: null, resourceVersionId: null, resourceCategory: null, image: null, imageWidth: null, imageHeight: null,
});

function decodedPdfText(pdf: Buffer) {
  const textStreams = decodedPdfStreams(pdf);
  return textStreams.flatMap((stream) => [...stream.matchAll(/<([0-9a-f]+)>/gi)].map(([, text]) => Buffer.from(text, "hex").toString("latin1"))).join("");
}

function decodedPdfStreams(pdf: Buffer) {
  return [...pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap(([, stream]) => {
    try { return [inflateSync(Buffer.from(stream, "latin1")).toString("latin1")]; } catch { return []; }
  });
}

function decodedPageTexts(pdf: Buffer) {
  const source = pdf.toString("latin1");
  const objects = new Map([...source.matchAll(/(\d+) 0 obj\n([\s\S]*?)endobj/g)].map(([, id, body]) => [id, body]));
  const pages = [...objects.values()].filter((body) => /\/Type \/Page\b/.test(body));
  return pages.map((page) => {
    const reference = page.match(/\/Contents\s+(\d+) 0 R/)?.[1];
    const stream = reference ? objects.get(reference)?.match(/stream\r?\n([\s\S]*?)\r?\nendstream/)?.[1] : null;
    if (!stream) return "";
    try {
      return [...inflateSync(Buffer.from(stream, "latin1")).toString("latin1").matchAll(/<([0-9a-f]+)>/gi)]
        .map(([, text]) => Buffer.from(text, "hex").toString("latin1"))
        .join("");
    } catch {
      return "";
    }
  });
}

describe("assigned Session Materials PDF", () => {
  it("keeps a 15-item Counselor Material checklist on one physical page when its trailing paragraph is empty", async () => {
    const checklist = Array.from({ length: 15 }, (_, index) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{
        type: "text",
        text: index === 0 || index === 14
          ? `Checklist item ${index + 1}: Reflect together.`
          : index < 2
          ? `Checklist item ${index + 1}: Review the counselor's observations and invite the couple to reflect on the communication patterns discussed during this session.`
          : `Checklist item ${index + 1}: Discuss the counselor's observations and reflect on communication patterns from this session.`,
      }] }],
    }));
    const { bytes } = await buildCounselorMaterialPdf([
      { id: "session-1-overview", title: "Session 1 Overview", richTextContent: { type: "doc", content: [
        { type: "bulletList", content: checklist },
        { type: "paragraph" },
      ] } },
    ], "https://app.example");
    const pageTexts = decodedPageTexts(bytes);

    expect(pageTexts).toHaveLength(1);
    for (let index = 1; index <= 15; index++) expect(pageTexts[0]).toContain(`Checklist item ${index}:`);
    expect(pageTexts[0]).toContain("1 / 1");
    expect(pageTexts[0]).not.toContain("2 / 2");
  });

  it("does not create a blank trailing page for a single short Counselor Material document", async () => {
    const { bytes } = await buildCounselorMaterialPdf([
      { id: "short", title: "Short guidance", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "One concise counseling instruction." }] }] } },
    ], "https://app.example");

    const pageTexts = decodedPageTexts(bytes);
    expect(pageTexts).toHaveLength(1);
    expect(pageTexts[0]).toContain("One concise counseling instruction.");
  });

  it("does not leave an extra page when a long document ends near a page boundary", async () => {
    const { bytes } = await buildCounselorMaterialPdf([
      { id: "boundary", title: "Boundary guidance", richTextContent: { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "Counselor guidance at the page boundary. ".repeat(125) }] },
        { type: "paragraph" },
      ] } },
    ], "https://app.example");

    const pageTexts = decodedPageTexts(bytes);
    expect(pageTexts.length).toBeGreaterThan(1);
    expect(pageTexts.every((text) => text.includes("Counselor guidance at the page boundary."))).toBe(true);
  });

  it("gives each of three Counselor Material documents one content-bearing page without blank separators", async () => {
    const docs = ["First counselor topic", "Second counselor topic", "Third counselor topic"].map((topic, index) => ({
      id: `topic-${index + 1}`,
      title: topic,
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `${topic} discussion guidance.` }] }] },
    }));
    const { bytes } = await buildCounselorMaterialPdf(docs, "https://app.example");
    const pageTexts = decodedPageTexts(bytes);

    expect(pageTexts).toHaveLength(3);
    expect(pageTexts[0]).toContain("First counselor topic discussion guidance.");
    expect(pageTexts[1]).toContain("Second counselor topic discussion guidance.");
    expect(pageTexts[2]).toContain("Third counselor topic discussion guidance.");
  });

  it("builds a separate Counselor Material PDF with ordered document page breaks and Rich Text colors", async () => {
    const pages = [
      { id: "counselor-first", title: "Counselor opening", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Private counselor guidance. ".repeat(240), marks: [{ type: "textColor", attrs: { color: "forest" } }] }] }] } },
      { id: "counselor-second", title: "Counselor reflection", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Private reflection prompt" }] }] } },
    ];
    const { bytes, filename } = await buildCounselorMaterialPdf(pages, "https://app.example");
    const pageTexts = decodedPageTexts(bytes);
    const secondDocumentPage = pageTexts.findIndex((text) => text.includes("Private reflection prompt"));

    expect(filename).toBe("Counselor Material.pdf");
    expect(pageTexts[0]).toContain("Counselor opening");
    expect(pageTexts[secondDocumentPage]).toContain("Counselor reflection");
    expect(secondDocumentPage).toBeGreaterThan(1);
    expect(pageTexts.slice(0, secondDocumentPage).every((text) => !text.includes("Counselor reflection"))).toBe(true);
    expect(decodedPdfText(bytes)).toContain("Private counselor guidance");
    expect(bytes.toString("latin1")).toContain("Counselor Material");
  });

  it("starts each printable top-level document on a new page while allowing a document to span pages", async () => {
    const first = {
      ...page("Document One", 1, "unused"),
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "First document body. ".repeat(240) }] }] },
    };
    const second = page("Document Two", 2, "Second document opening");
    const { bytes } = await buildSessionMaterialsPdf("Session Packet", [first, second], "https://app.example");
    const pageTexts = decodedPageTexts(bytes);
    const secondDocumentPage = pageTexts.findIndex((text) => text.includes("Second document opening"));

    expect(pageTexts.length).toBeGreaterThan(2);
    expect(pageTexts.slice(0, secondDocumentPage).some((text) => text.includes("First document body"))).toBe(true);
    expect(secondDocumentPage).toBeGreaterThan(0);
    expect(pageTexts[secondDocumentPage]).toContain("Document Two");
    expect(pageTexts.slice(0, secondDocumentPage).every((text) => !text.includes("Document Two"))).toBe(true);
    expect(pageTexts.every((text) => text.replace(/Resonate Marriage Ministry|\d+ \/ \d+/g, "").trim().length > 0)).toBe(true);
  });

  it("excludes dedicated Video / Link and audio/video resources without blank placeholders", async () => {
    const media: SessionMaterialsPdfBlock[] = [
      { ...page("Video Link", 1, "unused"), blockType: "video_link", title: "Private video title", url: "https://video.example/watch", description: "Private video description" },
      { ...page("Audio", 2, "unused"), blockType: "library_resource", resourceId: "audio-id", resourceVersionId: "audio-version", resourceCategory: "audio", title: "Private audio title", description: "Private audio description" },
      { ...page("Video", 3, "unused"), blockType: "library_resource", resourceId: "video-id", resourceVersionId: "video-version", resourceCategory: "video", title: "Private uploaded video title", description: "Private uploaded video description" },
    ];
    expect(media.every((block) => !isPrintableSessionMaterialPdfBlock(block))).toBe(true);
    const { bytes } = await buildSessionMaterialsPdf("Media only session", media, "https://app.example");

    expect(decodedPageTexts(bytes)).toHaveLength(1);
    const text = decodedPdfText(bytes);
    for (const excluded of ["Private video title", "Private video description", "video.example", "Private audio title", "Private audio description", "Private uploaded video title", "Private uploaded video description"]) {
      expect(text).not.toContain(excluded);
    }
    expect(bytes.toString("latin1")).not.toContain("/URI");
  });

  it("keeps printable content between excluded media blocks without adding empty pages", async () => {
    const before = page("Before media", 1, "First printable document");
    const audio = { ...page("Audio", 2, "unused"), blockType: "library_resource" as const, resourceId: "audio-id", resourceVersionId: "audio-version", resourceCategory: "audio" as const, title: "Excluded audio", description: "Excluded description" };
    const after = page("After media", 3, "Second printable document");
    const { bytes } = await buildSessionMaterialsPdf("Mixed packet", [before, audio, after], "https://app.example");
    const pages = decodedPageTexts(bytes);
    const secondIndex = pages.findIndex((text) => text.includes("Second printable document"));

    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("First printable document");
    expect(pages[1]).toContain("Second printable document");
    expect(secondIndex).toBe(1);
    expect(decodedPdfText(bytes)).not.toContain("Excluded audio");
    expect(decodedPdfText(bytes)).not.toContain("Excluded description");
  });

  it("places the Resonate brand name in the PDF header above the Session title", async () => {
    const { bytes } = await buildSessionMaterialsPdf("Marriage Connection", [], "https://app.example");
    const content = decodedPdfText(bytes);
    expect(content.indexOf("Resonate Marriage Ministry")).toBeGreaterThanOrEqual(0);
    expect(content.indexOf("Marriage Connection")).toBeGreaterThan(content.indexOf("Resonate Marriage Ministry"));
  });

  it("keeps selected snapshot order and emits a US Letter PDF with only supplied blocks", async () => {
    const ordered = sessionSnapshotOrder([page("Second", 2, "Selected second"), page("First", 1, "Selected first")]);
    expect(ordered.map(({ id }) => id)).toEqual(["First", "Second"]);
    const { bytes, filename } = await buildSessionMaterialsPdf("Marriage Connection", ordered, "https://app.example");
    expect(filename).toBe("Marriage Connection.pdf");
    expect(bytes.subarray(0, 8).toString("ascii")).toBe("%PDF-1.3");
    expect(bytes.toString("latin1")).toContain("/MediaBox [0 0 612 792]");
    expect(bytes.toString("latin1")).not.toContain("Excluded current curriculum");
  });

  it("renders titled Rich Text metadata normally and omits blank metadata without losing the authored Page heading", async () => {
    const titled = { ...page("Titled page", 1, "unused"), title: "Repeated title", richTextContent: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Repeated title" }] }, { type: "paragraph", content: [{ type: "text", text: "Titled body" }] }] } };
    const untitled = { ...page("Untitled page", 2, "unused"), title: "  \n ", richTextContent: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Page heading retained" }] }, { type: "paragraph", content: [{ type: "text", text: "Untitled body" }] }] } };
    const { bytes } = await buildSessionMaterialsPdf("Session", [titled, untitled], "https://app.example");
    const text = decodedPdfText(bytes);

    expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
    expect(text.match(/Repeated title/g)).toHaveLength(2);
    expect(text).toContain("Titled body");
    expect(text).toContain("Page heading retained");
    expect(text).toContain("Untitled body");
  });

  it("includes printable pinned Resources and preserves safe Rich Text hyperlinks", async () => {
    const blocks = [
      { ...page("Resource", 1, "Resource text"), blockType: "library_resource" as const, title: "Pinned resource", description: "Helpful reading", richTextContent: null, resourceId: "resource-1", resourceVersionId: "pinned-version", resourceCategory: "document" as const },
      { ...page("Link", 2, "unused"), richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read this resource", marks: [{ type: "link", attrs: { href: "https://documents.example/guide.pdf" } }] }] }] } },
    ];
    const { bytes } = await buildSessionMaterialsPdf("Session", blocks, "https://app.example");
    const pdf = bytes.toString("latin1");
    expect(pdf).toContain("/resource-library/resource-1/open?version=pinned-version");
    expect(pdf).toContain("https://documents.example/guide.pdf");
    expect(decodedPdfText(bytes)).toContain("Read this resource");
  });

  it("embeds a supported pinned Resource image and links to its authorized version", async () => {
    const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#50a684" } }).png().toBuffer();
    const block = { ...page("Image", 1, "Image"), blockType: "library_resource" as const, title: "Pinned image", richTextContent: null, resourceId: "resource-image", resourceVersionId: "image-version", resourceCategory: "image" as const, image, imageWidth: 2, imageHeight: 2 };
    const { bytes } = await buildSessionMaterialsPdf("Session", [block], "https://app.example");
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
    expect(bytes.toString("latin1")).toContain("/resource-library/resource-image/open?version=image-version");
  });

  it("fails safely on unsupported rich text nodes rather than silently omitting content", async () => {
    await expect(buildSessionMaterialsPdf("Session", [{ ...page("Bad", 1, "Unused"), richTextContent: { type: "doc", content: [{ type: "image", attrs: { src: "https://example.test/image.png" } }] } }], "https://app.example")).rejects.toThrow("unsupported content");
  });

  it("preserves text from legacy link marks without an href as non-clickable content", async () => {
    const block = {
      ...page("Legacy link", 1, "ignored"),
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This link has no destination", marks: [{ type: "link", attrs: {} }] }] }] },
    };
    const { bytes } = await buildSessionMaterialsPdf("Session", [block], "https://app.example");

    expect(decodedPdfText(bytes)).toContain("This link has no destination");
    expect(bytes.toString("latin1")).not.toContain("/URI");
  });

  it("still rejects non-empty unsafe rich-text link destinations", async () => {
    const block = {
      ...page("Unsafe link", 1, "ignored"),
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Unsafe destination", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] },
    };

    await expect(buildSessionMaterialsPdf("Session", [block], "https://app.example")).rejects.toThrow("invalid link");
  });

  it("flows long paragraphs and lists across measured pages with a footer on every content page", async () => {
    const longParagraph = "Long paragraph content wraps naturally and remains inside the printable page width. ".repeat(180);
    const longList = Array.from({ length: 28 }, (_, index) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{ type: "text", text: "List entry " + (index + 1) + ": " + "wrapped list body text ".repeat(14) }] }],
    }));
    const block: SessionMaterialsPdfBlock = {
      ...page("Long layout", 1, "ignored"),
      richTextContent: {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Heading stays with its opening paragraph" }] },
          { type: "paragraph", content: [{ type: "text", text: longParagraph }] },
          { type: "orderedList", attrs: { start: 4 }, content: longList },
          { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quote before normal content" }] }] },
          { type: "paragraph", content: [{ type: "text", text: "Normal indentation is restored after the quote" }] },
        ],
      },
    };
    const { bytes } = await buildSessionMaterialsPdf("Long layout", [block], "https://app.example");
    const pageTexts = decodedPageTexts(bytes);

    expect(pageTexts.length).toBeGreaterThan(2);
    expect(pageTexts[0]).toContain("Heading stays with its opening paragraph");
    expect(decodedPdfText(bytes)).toContain("Normal indentation is restored after the quote");
    expect(pageTexts.every((text, index) => text.includes((index + 1) + " / " + pageTexts.length))).toBe(true);
    expect(pageTexts.every((text) => text.replace(/Resonate Marriage Ministry|\d+ \/ \d+/g, "").trim().length > 0)).toBe(true);
    expect(decodedPdfText(bytes)).toContain("List entry 28");
  });

  it("preserves mixed inline marks, nested list numbering, and quote indentation", async () => {
    const block: SessionMaterialsPdfBlock = {
      ...page("Formatting", 1, "ignored"),
      richTextContent: {
        type: "doc",
        content: [
          { type: "paragraph", content: [
            { type: "text", text: "Bold italic", marks: [{ type: "bold" }, { type: "italic" }] },
            { type: "text", text: " underlined", marks: [{ type: "underline" }] },
            { type: "text", text: " struck", marks: [{ type: "strike" }] },
            { type: "text", text: " code", marks: [{ type: "code" }] },
            { type: "text", text: " linked", marks: [{ type: "link", attrs: { href: "https://example.test" } }] },
          ] },
          { type: "bulletList", content: [{ type: "listItem", content: [
            { type: "paragraph", content: [{ type: "text", text: "Outer bullet" }] },
            { type: "orderedList", attrs: { start: 3 }, content: [
              { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Nested item" }] }] },
            ] },
          ] }] },
          { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quoted content" }] }] },
          { type: "paragraph", content: [{ type: "text", text: "Unindented content after quote" }] },
          { type: "codeBlock", content: [{ type: "text", text: "const stable = true;" }] },
        ],
      },
    };
    const { bytes } = await buildSessionMaterialsPdf("Formatting", [block], "https://app.example");
    const text = decodedPdfText(bytes);

    for (const expected of ["Bold italic", "underlined", "struck", "code", "linked", "Outer bullet", "3.", "Nested item", "Quoted content", "Unindented content after quote", "const stable = true;"]) {
      expect(text).toContain(expected);
    }
    expect(bytes.toString("latin1")).toContain("https://example.test/");
  });

  it("renders semantic Small Text paragraphs at a smaller PDF size while retaining inline formatting", async () => {
    const block: SessionMaterialsPdfBlock = {
      ...page("Small note", 1, "unused"),
      richTextContent: { type: "doc", content: [
        { type: "paragraph", attrs: { textSize: "small" }, content: [{ type: "text", text: "A small disclaimer", marks: [{ type: "italic" }] }] },
        { type: "paragraph", content: [{ type: "text", text: "A regular paragraph" }] },
      ] },
    };
    const { bytes } = await buildSessionMaterialsPdf("Session", [block], "https://app.example");
    const streams = decodedPdfStreams(bytes).join("\n");
    expect(decodedPdfText(bytes)).toContain("A small disclaimer");
    expect(streams).toMatch(/8\.5\s+Tf/);
    expect(streams).toMatch(/10\.5\s+Tf/);
    expect(bytes.toString("latin1")).toContain("Helvetica-Oblique");
  });

  it("renders allowlisted Rich Text colors in PDFs and rejects unsupported color values", async () => {
    const colored = {
      ...page("Colored text", 1, "unused"),
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [
        { type: "text", text: "Ocean bold", marks: [{ type: "textColor", attrs: { color: "ocean" } }, { type: "bold" }] },
        { type: "text", text: " default ink" },
      ] }] },
    };
    const { bytes } = await buildSessionMaterialsPdf("Session", [colored], "https://app.example");
    const streams = decodedPdfStreams(bytes).join("\n");
    expect(decodedPdfText(bytes)).toContain("Ocean bold");
    expect(decodedPdfText(bytes)).toContain("default ink");
    expect(streams).toMatch(/0\.2549019607843137\s+0\.4549019607843137\s+0\.5529411764705883\s+scn/);

    const unsupported = { ...colored, richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Unsafe", marks: [{ type: "textColor", attrs: { color: "#fff" } }] }] }] } };
    await expect(buildSessionMaterialsPdf("Session", [unsupported], "https://app.example")).rejects.toThrow("unsupported text color");
  });

  it("exports shared title, heading, paragraph, list, Small Text, color, emphasis, and link formatting on one page", async () => {
    const formatted = {
      ...page("Formatted page", 1, "unused"),
      richTextContent: { type: "doc", content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Primary heading" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Secondary heading" }] },
        { type: "paragraph", content: [
          { type: "text", text: "Bold italic", marks: [{ type: "bold" }, { type: "italic" }] },
          { type: "text", text: " ocean link", marks: [{ type: "textColor", attrs: { color: "ocean" } }, { type: "link", attrs: { href: "https://formatting.example/guide" } }] },
        ] },
        { type: "paragraph", attrs: { textSize: "small" }, content: [{ type: "text", text: "Small note" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Outer item" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Nested item" }] }] }] }] }] },
        { type: "orderedList", attrs: { start: 2 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Numbered item" }] }] }] },
      ] },
    };
    const { bytes } = await buildSessionMaterialsPdf("Session", [formatted], "https://app.example");
    const pageTexts = decodedPageTexts(bytes);
    const streams = decodedPdfStreams(bytes).join("\n");
    const text = decodedPdfText(bytes);

    expect(pageTexts).toHaveLength(1);
    for (const phrase of ["Formatted page", "Primary heading", "Secondary heading", "Bold italic", "ocean link", "Small note", "Outer item", "Nested item", "2.", "Numbered item"]) {
      expect(text).toContain(phrase);
    }
    expect(streams).toMatch(/\/F\d+ 15 Tf/);
    expect(streams).toMatch(/\/F\d+ 18 Tf/);
    expect(streams).toMatch(/\/F\d+ 13\.5 Tf/);
    expect(streams).toMatch(/\/F\d+ 8\.5 Tf/);
    expect(bytes.toString("latin1")).toContain("/URI (https://formatting.example/guide)");
    expect(bytes.toString("latin1")).toContain("/Count 1");
  });

  it("rejects unsupported paragraph text-size metadata rather than silently changing it", async () => {
    const malformed = { ...page("Bad style", 1, "unused"), richTextContent: { type: "doc", content: [{ type: "paragraph", attrs: { textSize: "huge" }, content: [{ type: "text", text: "Text" }] }] } };
    await expect(buildSessionMaterialsPdf("Session", [malformed], "https://app.example")).rejects.toThrow("unsupported paragraph formatting");
  });
});
