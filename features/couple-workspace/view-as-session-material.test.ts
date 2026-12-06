import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content }: { content: Record<string, unknown> }) => createElement("div", { "data-rich-text": JSON.stringify(content) }),
}));

import type { ViewAsCoupleSessionMaterial } from "@/features/auth/view-as-couple-session-material";
import { ViewAsCoupleSessionMaterialView } from "./view-as-session-material";

const data: ViewAsCoupleSessionMaterial = {
  session: { id: "b2d610e3-4597-43b4-bd68-53e050eb74d1", actualSequence: 1, number: 2, title: "Session Two", status: "active", caseCompleted: false },
  materials: [
    { key: "page-1", persistedId: "page-1", blockType: "rich_text", title: "Welcome", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Pinned released text." }] }] }, url: "", description: "", resourceId: null, resourceVersionId: null, resourceCategory: null, resource: null },
    { key: "resource-1", persistedId: "resource-1", blockType: "library_resource", title: "Handout", richTextContent: null, url: "", description: "Pinned resource metadata", resourceId: "resource-id", resourceVersionId: "version-id", resourceCategory: "document", resource: {
      id: "resource-id", title: "Handout", description: "Pinned resource metadata", category: "document", archivedAt: null, createdAt: "", updatedAt: "", canManage: false,
      currentVersion: { originalFilename: "handout.pdf", mimeType: "application/pdf", sizeBytes: 1200, uploadedAt: "2026-01-01T00:00:00.000Z" }, previewUrl: null,
    } },
  ],
};

describe("unmounted View As Couple Session Material presentation foundation", () => {
  it("reuses shared page navigation and Session Material formatting without PDF or privileged resource actions", () => {
    const html = renderToStaticMarkup(createElement(ViewAsCoupleSessionMaterialView, { data }));
    expect(html).toContain("Session 2: Session Two");
    expect(html).toContain("Pinned released text.");
    expect(html).toContain('data-preview-page-navigation="Session Material"');
    expect(html).toContain("Page 1 of 1");
    expect(html).toContain("Handout");
    expect(html).toContain("Resource file access is unavailable in this read-only view.");
    expect(html).not.toContain("Preview PDF");
    expect(html).not.toContain("Download PDF");
    expect(html).not.toContain("/resource-library/");
    expect(html).not.toContain("signedUrl");
  });

  it("does not add page-load mutation hooks or expose Couple Homework or Counselor Material", () => {
    const html = renderToStaticMarkup(createElement(ViewAsCoupleSessionMaterialView, { data }));
    const source = readFileSync("features/couple-workspace/view-as-session-material.tsx", "utf8");
    expect(source).not.toMatch(/HomeworkProgressRealtime|CaseLifecycleRealtime|startAssessment|createDraft|sendEmail/i);
    expect(source).not.toContain("CounselorMaterial");
    expect(html).not.toContain("Submit Homework");
    expect(html).not.toContain("Counselor Material");
  });
});
