import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("./rich-text-editor", () => ({
  RichTextEditor: ({ content }: { content: Record<string, unknown> }) => createElement("div", { "data-editor-content": JSON.stringify(content) }),
  RichTextReadOnly: ({ content }: { content: Record<string, unknown> }) => createElement("div", { "data-read-only-content": JSON.stringify(content) }),
}));
vi.mock("./pdf-import/import-dialog", () => ({ SessionMaterialPdfImport: () => createElement("button", null, "Import PDF") }));

import { CounselorMaterialEditor, CounselorMaterialPagesView } from "./counselor-material-editor";
import { emptyCounselorMaterialState, type CounselorMaterialPage } from "./counselor-material-model";

const pages: CounselorMaterialPage[] = [
  { id: "page-one", title: "Session opening", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Private opening exercise" }] }] } },
  { id: "page-two", title: "Second page", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Second private resource" }] }] } },
];
const editorSource = readFileSync(join(process.cwd(), "features/session-builder/counselor-material-editor.tsx"), "utf8");

describe("Counselor Material page editor and viewer", () => {
  it("reuses page navigation, the Rich Text editor, and review-first PDF Import without changing session data", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialEditor, {
      state: { ...emptyCounselorMaterialState, pages }, onChange: vi.fn(), archived: false,
    }));
    expect(markup).toContain('aria-label="Counselor Material Pages"');
    expect(markup).toContain("bg-material-document-canvas p-4 sm:p-5");
    expect(markup).toContain("Session opening");
    expect(markup).toContain("Page content");
    expect(markup).toContain("data-editor-content=");
    expect(markup).toContain("Import PDF");
    expect(markup).toContain("Delete Page");
    expect(editorSource).toContain('title="Delete Counselor Material Page"');
    expect(editorSource).toContain('resourceLabel="PAGE TO DELETE"');
    expect(editorSource).toContain("Previously published Counselor Material and activated case-session snapshots remain unchanged.");
    expect(editorSource).toContain('confirmation !== "DELETE"');
    expect(markup).not.toContain("Second private resource");
  });

  it("presents only the Preview-selected Counselor Material page and explicitly reports an empty state", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialPagesView, { pages, selectedPageId: "page-two" }));
    expect(markup).toContain('data-document-presentation="material"');
    expect(markup).toContain("bg-material-document-canvas");
    expect(markup).toContain("max-w-[43.333rem]");
    expect(markup).toContain('aria-label="Second page"');
    expect(markup).toContain("Second private resource");
    expect(markup).not.toContain("Private opening exercise");
    expect(markup).not.toContain('aria-label="Counselor Material Pages"');
    expect(renderToStaticMarkup(createElement(CounselorMaterialPagesView, { pages: [] }))).toContain("No Counselor Material was published when this Session was activated.");
  });
});
