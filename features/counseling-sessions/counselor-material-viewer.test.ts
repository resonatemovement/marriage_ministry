import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content }: { content: Record<string, unknown> }) => createElement("div", { "data-read-only-content": JSON.stringify(content) }),
}));

import { CounselorMaterialCaseViewer } from "./counselor-material-viewer";
import type { CounselorMaterialPage } from "@/features/session-builder/counselor-material-model";

const pages: CounselorMaterialPage[] = [
  { id: "page-1", title: "Opening", richTextContent: { type: "doc", content: [{ type: "paragraph" }] } },
  { id: "page-2", title: "Reflection", richTextContent: { type: "doc", content: [{ type: "paragraph" }] } },
];
const source = readFileSync(join(process.cwd(), "features/counseling-sessions/counselor-material-viewer.tsx"), "utf8");

describe("Counselor Material modal viewer", () => {
  it("keeps the case tab as a clear entry point until the dedicated modal is opened", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialCaseViewer, { caseSessionId: "case-session-id", pages }));
    expect(markup).toContain("View Counselor Material");
    expect(markup).toMatch(/class="[^"]*w-full[^"]*sm:w-fit[^"]*"/);
    expect(markup).not.toContain('data-read-only-content=');
    expect(source).toContain("Dialog.Content");
    expect(source).toContain("Dialog.Title");
  });

  it("provides accessible page navigation, scroll reset, responsive modal layout, and secure PDF actions", () => {
    expect(source).toContain('aria-label="Previous Counselor Material page"');
    expect(source).toContain('aria-label="Next Counselor Material page"');
    expect(source).toContain('aria-label="Select Counselor Material page"');
    expect(source).toContain("Page {selectedIndex + 1} of {pages.length}");
    expect(source).toContain("contentRef.current.scrollTop = 0");
    expect(source).toContain("sm:inset-auto sm:left-1/2 sm:top-1/2");
    expect(source).toContain("sm:-translate-x-1/2 sm:-translate-y-1/2");
    expect(source).toContain("sm:w-[calc(100vw-2rem)] sm:max-w-[1200px]");
    expect(source).toContain("md:w-[90vw]");
    expect(source).toContain("sm:h-[calc(100dvh-2rem)] sm:max-h-[900px]");
    expect(source).toContain("overflow-hidden bg-background");
    expect(source).toContain("min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto");
    expect(source).toContain("<footer className=");
    expect(source).toContain("/counselor-material-pdf${action");
    expect(source).toContain("credentials: \"same-origin\"");
    expect(source).toContain("cache: \"no-store\"");
    expect(source).toContain("pendingAction !== null");
    expect(source).toContain('<RichTextDocument title={selected.title} content={selected.richTextContent} />');
    expect(source).not.toContain("presentation=\"standard\"");
  });

  it("aligns the navigation controls to the warm-neutral document canvas", () => {
    expect(source).toContain('import { materialDocumentCanvasContainerClassName, RichTextDocument } from "@/components/shared/rich-text-document"');
    expect(source).toContain('className="shrink-0 border-b border-border bg-surface-muted/40 px-4 py-3 sm:px-8"');
    expect(source).toContain("${materialDocumentCanvasContainerClassName} grid min-w-0 gap-3");
  });

  it("shows an informative empty state rather than offering an empty PDF", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialCaseViewer, { caseSessionId: "case-session-id", pages: [] }));
    expect(markup).toContain("No Counselor Material was published when this Session was activated.");
    expect(markup).not.toContain("View Counselor Material");
  });
});
