import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { isAllowedUri } from "@tiptap/extension-link";

vi.mock("@tiptap/react", () => ({
  useEditor: () => ({
    isActive: () => false,
    chain: () => ({ focus: () => ({ setParagraph() {}, toggleHeading() {}, toggleBold() {}, updateAttributes() {}, toggleBulletList() {}, toggleOrderedList() {}, undo() {}, redo() {} }) }),
  }),
  EditorContent: ({ className }: { className: string }) => createElement("div", { className }),
}));

import { RichTextEditor, RichTextReadOnly, richTextEditorExtensions, richTextEditorViewportClass } from "./rich-text-editor";

describe("RichTextEditor extension configuration", () => {
  it("registers Link once through the explicitly configured extension", () => {
    const extensions = richTextEditorExtensions();
    expect(extensions[0]?.options).toMatchObject({ link: false });
    expect(extensions[1]?.name).toBe("link");
    expect(extensions[1]?.options).toMatchObject({ openOnClick: false });
  });

  it("keeps the structured Rich Text nodes and marks used by read-only rendering", () => {
    const schema = getSchema(richTextEditorExtensions());
    expect(schema.nodes.heading).toBeDefined();
    expect(schema.nodes.paragraph).toBeDefined();
    expect(schema.nodes.bulletList).toBeDefined();
    expect(schema.nodes.orderedList).toBeDefined();
    expect(schema.marks.bold).toBeDefined();
    expect(schema.marks.link?.spec.attrs).toMatchObject({ href: {}, target: {}, rel: {} });
    expect(schema.nodes.paragraph.spec.attrs).toMatchObject({ textSize: { default: null } });
  });

  it("serializes and restores the reusable semantic Small Text paragraph style", () => {
    const schema = getSchema(richTextEditorExtensions());
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", attrs: { textSize: "small" }, content: [{ type: "text", text: "A secondary note", marks: [{ type: "bold" }] }] }] });
    expect(doc.toJSON()).toMatchObject({ content: [{ type: "paragraph", attrs: { textSize: "small" }, content: [{ text: "A secondary note", marks: [{ type: "bold" }] }] }] });
    expect(schema.nodes.paragraph.spec.toDOM?.(doc.firstChild!)).toEqual(["p", { "data-text-size": "small" }, 0]);
  });

  it("supports the authored formatting nodes and retains safe-link URI validation", () => {
    const schema = getSchema(richTextEditorExtensions());
    expect(schema.nodes.heading).toBeDefined();
    expect(schema.nodes.paragraph).toBeDefined();
    expect(schema.nodes.hardBreak).toBeDefined();
    expect(schema.nodes.bulletList).toBeDefined();
    expect(schema.nodes.orderedList).toBeDefined();
    expect(schema.marks.bold).toBeDefined();
    expect(schema.marks.italic).toBeDefined();
    expect(schema.marks.link).toBeDefined();
    expect(isAllowedUri("https://example.com")).toBeTruthy();
    expect(isAllowedUri("javascript:alert(1)")).toBeFalsy();
    // Tiptap permits missing destinations on a link mark; its renderer normalizes disallowed hrefs to an empty href.
    expect(isAllowedUri(undefined)).toBeTruthy();
    expect(isAllowedUri("")).toBeTruthy();
    expect(isAllowedUri(" ")).toBeFalsy();
  });

  it("keeps the toolbar outside a bounded, internally scrolling editor viewport", () => {
    const markup = renderToStaticMarkup(createElement(RichTextEditor, { content: {}, onChange: () => undefined, enableSmallText: true }));
    const standardMarkup = renderToStaticMarkup(createElement(RichTextEditor, { content: {}, onChange: () => undefined }));
    expect(richTextEditorViewportClass).toContain("max-h-[min(28rem,45vh)]");
    expect(richTextEditorViewportClass).toContain("overflow-y-auto");
    expect(markup.indexOf("Paragraph")).toBeLessThan(markup.indexOf("max-h-[min(28rem,45vh)]"));
    expect(markup).toContain("sm:max-h-[28rem]");
    expect(markup).toContain("Undo");
    expect(markup).toContain("Redo");
    expect(markup).toContain("Small Text");
    expect(markup).toContain("13px");
    expect(standardMarkup).not.toContain("Small Text");
  });

  it("allows compact participant Rich Text while preserving default reader and authoring height", () => {
    const content = { type: "doc", content: [] };
    const compactMarkup = renderToStaticMarkup(createElement(RichTextReadOnly, { content, compact: true }));
    const defaultMarkup = renderToStaticMarkup(createElement(RichTextReadOnly, { content }));
    const editorMarkup = renderToStaticMarkup(createElement(RichTextEditor, { content, onChange: () => undefined, enableSmallText: true }));
    expect(compactMarkup).toContain("p-4");
    expect(compactMarkup).not.toContain("min-h-40");
    expect(defaultMarkup).toContain("min-h-40");
    expect(editorMarkup).toContain("min-h-40");
  });

  it("targets TipTap's actual paragraph element for Small Text in the shared read-only preview", () => {
    const content = { type: "doc", content: [{ type: "paragraph", attrs: { textSize: "small" }, content: [{ type: "text", text: "A short disclaimer" }] }, { type: "paragraph", content: [{ type: "text", text: "Ordinary body text" }] }] };
    const markup = renderToStaticMarkup(createElement(RichTextReadOnly, { content }));

    expect(markup).toContain("[&amp;_p[data-text-size=small]]:text-[13px]");
    expect(markup).toContain("[&amp;_p[data-text-size=small]]:leading-relaxed");
    expect(markup).not.toContain("[&amp;_.tiptap_p[data-text-size=small]]");
    expect(markup).not.toContain("[&amp;_p]:text-[13px]");
  });
});
