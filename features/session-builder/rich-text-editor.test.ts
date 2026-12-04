import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { isAllowedUri } from "@tiptap/extension-link";

vi.mock("@tiptap/react", () => ({
  useEditor: () => ({
    isActive: () => false,
    getAttributes: () => ({}),
    state: { selection: { from: 1, to: 1, empty: false } },
    can: () => ({ undo: () => false, redo: () => false }),
    chain: () => ({ focus() { return this; }, setTextSelection() { return this; }, setMark() { return this; }, unsetMark() { return this; }, setParagraph() {}, toggleHeading() {}, toggleBold() {}, updateAttributes() {}, toggleBulletList() {}, toggleOrderedList() {}, undo() {}, redo() {} }),
  }),
  EditorContent: ({ className }: { className: string }) => createElement("div", { className }),
}));

import { Editor, getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, redo, undo } from "@tiptap/pm/history";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyRichTextColorToSelection, RichTextEditor, RichTextReadOnly, richTextEditorExtensions, richTextEditorViewportClass } from "./rich-text-editor";
import { isRichTextColor, richTextColorPalette, richTextColorToken } from "./rich-text-colors";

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
    expect(schema.marks.textColor).toBeDefined();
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

  it("serializes allowlisted text colors alongside other marks and rejects unsupported values", () => {
    const schema = getSchema(richTextEditorExtensions());
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Ocean bold link", marks: [
      { type: "textColor", attrs: { color: "ocean" } }, { type: "bold" }, { type: "link", attrs: { href: "https://example.com", target: "_blank" } },
    ] }] }] });
    expect(doc.toJSON().content?.[0]?.content?.[0]?.marks).toEqual(expect.arrayContaining([
      { type: "textColor", attrs: { color: "ocean" } }, { type: "bold" },
    ]));
    expect(doc.toJSON().content?.[0]?.content?.[0]?.marks?.some((mark: { type: string }) => mark.type === "link")).toBe(true);
    const colorMark = schema.marks.textColor.create({ color: "ocean" });
    expect(schema.marks.textColor.spec.toDOM?.(colorMark, false)).toEqual(["span", { "data-text-color": "ocean" }, 0]);
    expect(() => schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Unsafe", marks: [{ type: "textColor", attrs: { color: "#ffffff; background:url(javascript:alert(1))" } }] }] }] })).toThrow("Unsupported Rich Text color");
    expect(isRichTextColor("ocean")).toBe(true);
    expect(isRichTextColor("#ffffff")).toBe(false);
  });

  it("keeps color marks backed by theme tokens for the shared editor and read-only renderers", () => {
    const stylesheet = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    for (const color of richTextColorPalette) {
      expect(stylesheet).toContain(`[data-text-color="${color.value}"]`);
      expect(stylesheet).toContain(`color: var(${color.token})`);
    }
    expect(richTextEditorExtensions().some((extension) => extension.name === "textColor")).toBe(true);
  });

  it("applies and removes a color only on the selected range", () => {
    const editor = new Editor({ extensions: richTextEditorExtensions(), content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Color only" }] }] } });
    applyRichTextColorToSelection(editor, { from: 1, to: 6 }, "ocean");
    expect(editor.getJSON().content?.[0]?.content).toEqual([
      { type: "text", text: "Color", marks: [{ type: "textColor", attrs: { color: "ocean" } }] },
      { type: "text", text: " only" },
    ]);
    applyRichTextColorToSelection(editor, { from: 1, to: 6 }, null);
    expect(JSON.stringify(editor.getJSON())).not.toContain("textColor");
    editor.destroy();
  });

  it("does not apply color when the selection is empty", () => {
    const editor = new Editor({ extensions: richTextEditorExtensions(), content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "No implicit color" }] }] } });
    expect(applyRichTextColorToSelection(editor, { from: 1, to: 1 }, "ocean")).toBe(false);
    expect(JSON.stringify(editor.getJSON())).not.toContain("textColor");
    editor.destroy();
  });

  it("records color-only formatting transactions in the existing Undo/Redo history", () => {
    const schema = getSchema(richTextEditorExtensions());
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Color only" }] }] });
    let state = EditorState.create({ schema, doc, plugins: [history()] });
    const selection = TextSelection.create(state.doc, 1, 6);
    const color = schema.marks.textColor.create({ color: "ocean" });
    state = state.apply(state.tr.setSelection(selection).addMark(1, 6, color));
    expect(state.doc.textContent).toBe("Color only");
    expect(state.doc.toJSON().content?.[0]?.content?.[0]?.marks).toContainEqual({ type: "textColor", attrs: { color: "ocean" } });

    expect(undo(state, (transaction) => { state = state.apply(transaction); })).toBe(true);
    expect(JSON.stringify(state.doc.toJSON())).not.toContain("textColor");
    expect(redo(state, (transaction) => { state = state.apply(transaction); })).toBe(true);
    expect(JSON.stringify(state.doc.toJSON())).toContain('"color":"ocean"');
  });

  it("uses the approved theme palette, named swatches, and accessible Text Color control", () => {
    const markup = renderToStaticMarkup(createElement(RichTextEditor, { content: {}, onChange: () => undefined }));
    expect(markup).toContain('aria-label="Text Color"');
    expect(markup).toContain('role="group" aria-label="Rich Text formatting controls"');
    for (const label of ["Paragraph", "Heading 2", "Heading 3", "Bold", "Text Color", "Bullet List", "Numbered List", "Insert/Edit Link", "Undo", "Redo"]) {
      expect(markup).toContain(`aria-label="${label}"`);
    }
    expect(markup).toContain('aria-label="Undo"');
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain('disabled=""');
    expect(markup).not.toContain("role=\"tooltip\"");
    expect(markup).not.toContain("title=\"Paragraph\"");
    expect(richTextColorPalette.map(({ label }) => label)).toEqual(["Ocean", "Deep Ocean", "Forest", "Amber", "Clay"]);
    expect(richTextColorPalette.every(({ value, token }) => isRichTextColor(value) && richTextColorToken(value) === token)).toBe(true);
  });

  it("renders toolbar tooltips through a portaled, collision-aware primitive", () => {
    const source = readFileSync(new URL("./rich-text-editor.tsx", import.meta.url), "utf8");

    expect(source).toContain("TooltipPrimitive.Provider");
    expect(source.match(/<TooltipPrimitive\.Portal>/g)).toHaveLength(2);
    expect(source).toContain('side="bottom" align="center" sideOffset={8} collisionPadding={8}');
    expect(source).toContain("<TooltipPrimitive.Trigger asChild>");
    expect(source).not.toContain("group-hover:block");
    expect(source).not.toContain("role=\"tooltip\" className={toolbarTooltipClass}");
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
    expect(markup).toContain("11.333px");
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

    expect(markup).toContain("[&amp;_p[data-text-size=small]]:text-[11.333px]");
    expect(markup).toContain("[&amp;_p[data-text-size=small]]:leading-[1.5]");
    expect(markup).not.toContain("[&amp;_.tiptap_p[data-text-size=small]]");
    expect(markup).not.toContain("[&amp;_p]:text-[13px]");
  });
});
