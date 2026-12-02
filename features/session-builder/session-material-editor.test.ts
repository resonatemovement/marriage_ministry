import { createElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./resource-actions", () => ({ refreshSessionResourceAccess: vi.fn(), findSessionResources: vi.fn() }));
vi.mock("./move-content-actions", () => ({
  getHomeworkMoveDestination: vi.fn(),
  moveSessionBuilderContent: vi.fn(),
}));

import { newStagedBlock, type StagedMaterialBlock } from "./editor-model";
import { SessionMaterialEditor, SessionMaterialForm } from "./session-material-editor";

const materialEditorSource = readFileSync(join(process.cwd(), "features/session-builder/session-material-editor.tsx"), "utf8");
const richTextSummarySource = readFileSync(join(process.cwd(), "components/shared/rich-text-summary.tsx"), "utf8");

const meaningfulContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "test" }] }],
};

function renderForm(title: string, richTextContent: Record<string, unknown>) {
  return renderToStaticMarkup(createElement(SessionMaterialForm, {
    block: { ...newStagedBlock("rich_text"), title, richTextContent },
    patch: vi.fn(),
    done: vi.fn(),
    message: null,
    showCancel: false,
    cancel: vi.fn(),
    chooseResource: vi.fn(),
  }));
}

describe("Session Material Rich Text authoring", () => {
  it("renders an optional title and enables the real Done editing control for a blank title and valid body", () => {
    const markup = renderForm("", meaningfulContent);

    expect(markup).toContain("Title (optional)");
    expect(markup).toContain('value=""');
    expect(markup).toContain("Done editing</button>");
    expect(markup).not.toContain("disabled=");
  });

  it("allows clearing an existing title while still requiring meaningful Rich Text content", () => {
    const clearedTitle = renderForm("", meaningfulContent);
    const emptyBody = renderForm("", { type: "doc", content: [{ type: "paragraph" }] });
    const titledBlock = renderForm("Existing title", meaningfulContent);

    expect(clearedTitle).toContain('value=""');
    expect(clearedTitle).not.toContain("disabled=");
    expect(emptyBody).toContain("disabled=");
    expect(titledBlock).toContain("Existing title");
    expect(titledBlock).not.toContain("disabled=");
  });
});

describe("Session Material Builder rows", () => {
  it("offers PDF Import alongside Add Page and keeps it out of archived/active edit states", () => {
    const editable = renderToStaticMarkup(createElement(SessionMaterialEditor, { blocks: [], archived: false, canManageRecommendations: true, updateBlocks: vi.fn() }));
    const archived = renderToStaticMarkup(createElement(SessionMaterialEditor, { blocks: [], archived: true, canManageRecommendations: true, updateBlocks: vi.fn() }));
    expect(editable.indexOf("Add Page")).toBeLessThan(editable.indexOf("Import PDF"));
    expect(editable).toContain('accept="application/pdf,.pdf"');
    expect(archived).not.toContain("Import PDF");
  });

  it("places a wrapping PAGE heading and controls above the white preview on desktop and mobile", () => {
    const longTitle = "Praying Together as a Couple Through Every Season";
    const page: StagedMaterialBlock = {
      ...newStagedBlock("rich_text"), key: "page-one", title: longTitle, richTextContent: meaningfulContent, isRecommended: true,
    };
    const video: StagedMaterialBlock = {
      ...newStagedBlock("video_link"), key: "video-one", title: "Watch together", url: "https://example.com/video", description: "Discuss this resource.",
    };
    const markup = renderToStaticMarkup(createElement(SessionMaterialEditor, {
      blocks: [page, video], archived: false, canManageRecommendations: true, updateBlocks: vi.fn(),
    }));

    const header = markup.indexOf('<header class="grid min-w-0 gap-2 sm:flex sm:items-center sm:justify-between">');
    const heading = markup.indexOf(`Page 1: ${longTitle}`);
    const include = markup.indexOf("Include by Default");
    const edit = markup.indexOf(">Edit</button>");
    const menu = markup.indexOf('aria-label="Material actions"');
    const preview = markup.indexOf('class="min-w-0 rounded-md border border-border bg-white p-4"');
    const pageCardEnd = markup.indexOf("Resources", preview);
    expect(header).toBeGreaterThanOrEqual(0);
    expect(heading).toBeGreaterThan(header);
    expect(include).toBeGreaterThan(heading);
    expect(edit).toBeGreaterThan(include);
    expect(menu).toBeGreaterThan(edit);
    expect(preview).toBeGreaterThan(menu);
    expect(pageCardEnd).toBeGreaterThan(preview);
    expect(markup.slice(header, preview)).toContain("break-words");
    expect(markup.slice(header, preview)).toContain("sm:flex sm:items-center sm:justify-between");
    expect(markup.slice(header, preview)).toContain("flex min-w-0 flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end");
    expect(markup.slice(preview, pageCardEnd)).not.toContain("Praying Together as a Couple Through Every Season");
    expect(markup.slice(preview, pageCardEnd)).toContain(">test</p>");
    expect(markup.slice(preview, pageCardEnd)).toContain("line-clamp-2");
    expect(markup.slice(preview, pageCardEnd)).not.toContain("Include by Default");
    expect(markup.slice(preview, pageCardEnd)).not.toContain('aria-label="Material actions"');
    expect(markup.match(/Include by Default/g)).toHaveLength(2);
    expect(markup.match(/aria-label="Material actions"/g)).toHaveLength(2);
    expect(markup).toContain("Watch together");
    expect(markup).toContain("sm:gap-3");
  });

  it("mounts the PAGE delete dialog outside the ellipsis menu and collapses expanded preview before opening", () => {
    const menuStart = materialEditorSource.indexOf("<DropdownMenuContent align=\"end\">");
    const menuEnd = materialEditorSource.indexOf("</DropdownMenuContent>", menuStart);
    const deleteDialog = materialEditorSource.indexOf("<Dialog.Root modal open={deleteDialogOpen}");
    const beginDelete = materialEditorSource.slice(materialEditorSource.indexOf("function beginDelete()"), materialEditorSource.indexOf("function closeDeleteDialog"));

    expect(menuStart).toBeGreaterThanOrEqual(0);
    expect(menuEnd).toBeGreaterThan(menuStart);
    expect(materialEditorSource.slice(menuStart, menuEnd)).toContain("onSelect={beginDelete}");
    expect(deleteDialog).toBeGreaterThan(menuEnd);
    expect(beginDelete.indexOf("setPreviewExpanded(false)")).toBeLessThan(beginDelete.indexOf("setDeleteDialogOpen(true)"));
    expect(materialEditorSource).toContain("expanded={previewExpanded} onExpandedChange={setPreviewExpanded}");
    expect(richTextSummarySource).toContain("const isExpanded = expanded ?? internalExpanded;");
  });

  it("requires exact uppercase DELETE and invokes the existing PAGE removal handler once", () => {
    const confirmationHandler = materialEditorSource.slice(materialEditorSource.indexOf("function confirmPageDelete()"), materialEditorSource.indexOf("const includeControl"));
    const dialogStart = materialEditorSource.indexOf("<Dialog.Root modal open={deleteDialogOpen}");
    const deleteDialog = materialEditorSource.slice(dialogStart, materialEditorSource.indexOf("</Dialog.Root>", dialogStart));

    expect(confirmationHandler).toContain('deleteConfirmation !== "DELETE"');
    expect(confirmationHandler).toContain("deleteStarted.current");
    expect(confirmationHandler.match(/\bremove\(\)/g)).toHaveLength(1);
    expect(deleteDialog).toContain("Delete Session Material Page");
    expect(deleteDialog).toContain("<Dialog.Root modal open={deleteDialogOpen}");
    expect(deleteDialog).toContain("{block.title.trim() || \"Untitled Page\"}");
    expect(deleteDialog).toContain("Type DELETE to confirm");
    expect(deleteDialog).toContain('disabled={deleteConfirmation !== "DELETE" || deletePending}');
    expect(deleteDialog).toContain("Previously published Session Materials and Couple snapshots remain unchanged.");
  });

  it("keeps cancel/close non-destructive and the dialog body scrollable above a stable responsive footer", () => {
    const closeHandler = materialEditorSource.slice(materialEditorSource.indexOf("function closeDeleteDialog"), materialEditorSource.indexOf("function confirmPageDelete"));
    const dialogStart = materialEditorSource.indexOf("<Dialog.Root modal open={deleteDialogOpen}");
    const deleteDialog = materialEditorSource.slice(dialogStart, materialEditorSource.indexOf("</Dialog.Root>", dialogStart));

    expect(closeHandler).not.toContain("remove()");
    expect(deleteDialog).toContain('aria-label="Close delete Session Material Page dialog"');
    expect(deleteDialog).toContain("max-h-[90dvh]");
    expect(deleteDialog).toContain("min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain");
    expect(deleteDialog).toContain("flex shrink-0 flex-col-reverse justify-end gap-2 border-t border-border");
    expect(deleteDialog).toContain("sm:w-[min(450px,calc(100vw-2rem))]");
    expect(deleteDialog).toContain("text-base font-normal text-text-primary focus-visible:bg-sidebar-accent sm:text-sm");
    expect(deleteDialog).toContain("Cancel</Dialog.Close>");
    expect(deleteDialog).toContain(">Delete Page</button>");
  });
});
