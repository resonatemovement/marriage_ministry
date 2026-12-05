import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dialog = readFileSync(join(process.cwd(), "features/session-builder/pdf-import/import-dialog.tsx"), "utf8");
const sessionMaterialEditor = readFileSync(join(process.cwd(), "features/session-builder/session-material-editor.tsx"), "utf8");
const counselorMaterialEditor = readFileSync(join(process.cwd(), "features/session-builder/counselor-material-editor.tsx"), "utf8");

describe("shared PDF Import review integration", () => {
  it("exposes accessible Undo and Redo actions and disables them when their histories are empty", () => {
    expect(dialog).toContain('aria-label="Undo PDF import review change"');
    expect(dialog).toContain('aria-label="Redo PDF import review change"');
    expect(dialog).toContain('disabled={!history.past.length}');
    expect(dialog).toContain('disabled={!history.future.length}');
    expect(dialog).toContain('dispatch({ type: "undo" })');
    expect(dialog).toContain('dispatch({ type: "redo" })');
  });

  it("tracks all approved editing operations and discards review history on close", () => {
    expect(dialog).toContain('type: "change", next: { ...history.present, pages: next }');
    expect(dialog).toContain('type: "change", next: { pages: next, selectedId: split[1].id, splitAfter: "" }');
    expect(dialog).toContain('type: "change", next: { pages: [...pages.slice(0, selectedIndex), combined');
    expect(dialog).toContain('type: "commit-title", previous: renameStart.current');
    expect(dialog).toContain('type: "reset", next: { pages: [], selectedId: null, splitAfter: "" }');
  });

  it("disables title-only/empty split points, explains eligibility, and guards Split independently", () => {
    expect(dialog).toContain("const valid = validSplitPoints.has(after)");
    expect(dialog).toContain("disabled={!valid}");
    expect(dialog).toContain("would leave a title-only or empty section");
    expect(dialog).toContain("both resulting pages need paragraph or list content");
    expect(dialog).toContain("!validSplitPoints.has(Number(splitAfter))");
  });

  it("is reused by both Session Material and Counselor Material editors", () => {
    expect(sessionMaterialEditor).toContain('from "./pdf-import/import-dialog"');
    expect(counselorMaterialEditor).toContain('from "./pdf-import/import-dialog"');
    expect(sessionMaterialEditor).toContain("<SessionMaterialPdfImport");
    expect(counselorMaterialEditor).toContain("<SessionMaterialPdfImport");
  });

  it("uses the same shared document frame as the Admin and participant preview instead of custom Rich Text styles", () => {
    expect(dialog).toContain("<RichTextDocument title={selected.title || \"Untitled Page\"} content={selected.content} presentation=\"standard\" />");
    expect(dialog).not.toContain("[&_.tiptap_h2]:text-xl");
    expect(dialog).not.toContain("<h2 className=\"font-heading text-xl font-bold text-text-primary\">");
  });
});
