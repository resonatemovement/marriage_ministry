import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content }: { content: Record<string, unknown> }) => createElement("pre", null, JSON.stringify(content)),
}));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const SelectedValue = React.createContext<string | null>(null);
  return {
    Select: ({ value, children }: { value: string; children: ReactNode }) => React.createElement(SelectedValue.Provider, { value }, React.createElement("div", { "data-select-value": value }, children)),
    SelectContent: ({ children }: { children: ReactNode }) => React.createElement("div", { role: "listbox" }, children),
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => React.createElement("div", { role: "option", "data-value": value }, children),
    SelectTrigger: ({ "aria-label": ariaLabel }: { "aria-label": string }) => React.createElement("button", { "aria-label": ariaLabel }),
    SelectValue: () => {
      const value = React.useContext(SelectedValue);
      return React.createElement("span", { "data-selected-value": value }, value);
    },
  };
});

import { SessionMaterialPreviewContent, sessionPreviewPagePosition, sessionPreviewTargetPage, SessionPreviewTabs } from "./session-preview";
import type { StagedMaterialBlock } from "./editor-model";
import type { ResourceCategory } from "@/features/resource-library/policy";

const page = (key: string, title: string, text: string): StagedMaterialBlock => ({
  key, persistedId: key, blockType: "rich_text", title,
  richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  url: "", description: "",
});

const resource = (key: string, title: string): StagedMaterialBlock => ({
  key, persistedId: key, blockType: "video_link", title, richTextContent: null,
  url: "https://example.com/resource", description: "Staged resource description",
});

function render(blocks: StagedMaterialBlock[]) {
  return renderToStaticMarkup(createElement(SessionMaterialPreviewContent, { blocks }));
}

describe("Session Material Preview", () => {
  it.each(["image", "document", "audio", "video"] as ResourceCategory[])("renders %s through the shared private Resource presentation", (category) => {
    const id = `${category}-id`;
    const block: StagedMaterialBlock = { key: id, persistedId: id, blockType: "library_resource", title: "", richTextContent: null,
      url: "", description: "", resourceId: id, resourceCategory: category,
      resource: { id, title: `Canonical ${category}`, description: "Current description", category, archivedAt: null,
        createdAt: "", updatedAt: "", canManage: false, currentVersion: { originalFilename: "opaque-original-name.pdf", mimeType: category === "image" ? "image/avif" : category === "document" ? "application/pdf" : category === "audio" ? "audio/mpeg" : "video/mp4", sizeBytes: 2048, uploadedAt: "" }, previewUrl: null } };
    const markup = renderToStaticMarkup(createElement(SessionMaterialPreviewContent, { blocks: [block], resourceAccess: { [id]: "https://private.example/signed" } }));
    expect(markup).toContain(`Canonical ${category}`);
    expect(markup).toContain("Current description");
    expect(markup).toContain(`/resource-library/${id}/open`);
    expect(markup).toContain(`/resource-library/${id}/download`);
    if (category === "image") expect(markup).toContain("<img");
    if (category === "document") {
      expect(markup).toContain("PDF · 2 KB");
      expect(markup).not.toContain("opaque-original-name.pdf");
    }
    if (category === "audio") expect(markup).toContain("<audio");
    if (category === "video") expect(markup).toContain("<video");
    expect(markup).not.toContain("https://private.example/signed</");
  });
  it("uses the released Resource preview and pinned version links for Couple Session snapshots", () => {
    const block: StagedMaterialBlock = { key: "image", persistedId: "image", blockType: "library_resource", title: "", richTextContent: null,
      url: "", description: "", resourceId: "resource", resourceVersionId: "version-2", resourceCategory: "image",
      resource: { id: "resource", title: "Released image", description: null, category: "image", archivedAt: null, createdAt: "", updatedAt: "", canManage: false,
        currentVersion: { originalFilename: "released.avif", mimeType: "image/avif", sizeBytes: 2048, uploadedAt: "" }, previewUrl: "https://private.example/released" } };
    const markup = render([block]);
    expect(markup).toContain('src="https://private.example/released"');
    expect(markup).toContain("/resource-library/resource/open?version=version-2");
    expect(markup).toContain("/resource-library/resource/download?version=version-2");
  });
  it("shows one current Page with its title, full staged content, count, and first-page navigation state", () => {
    const markup = render([page("p1", "Communication and Expectations", "Staged Page text"), page("p2", "Second Page", "Second staged text")]);
    expect(markup).toContain("Page 1 of 2");
    expect(markup).toContain("Communication and Expectations");
    expect(markup).toContain('data-document-presentation="material" class="mx-auto w-full min-w-0 max-w-[1100px] rounded-xl bg-material-document-canvas p-3 sm:p-5 lg:p-8"');
    expect(markup).toContain('<article class="rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-5 sm:p-8 w-full shadow-sm"><div class="min-w-0 mx-auto w-full max-w-[43.333rem]">');
    expect(markup).toMatch(/<h2 class="rich-text-document-title [^"]*text-xl [^"]*">Communication and Expectations<\/h2>/);
    expect(markup).toContain('aria-label="Session Material Page" class="grid gap-5"');
    expect(markup).toContain("Staged Page text");
    expect(markup).not.toContain("Second Page");
    expect(markup).not.toContain("Second staged text");
    expect(markup).toMatch(/disabled=""[^>]*>Previous Page/);
    expect(markup).toContain(">Next Page</button>");
  });

  it("uses a shared wide document surface for Builder and Couple Session Material views", () => {
    const blocks = [page("p1", "First", "Body")];
    const builderMarkup = renderToStaticMarkup(createElement(SessionMaterialPreviewContent, { blocks, fullWidth: true }));
    expect(builderMarkup).toContain('class="grid w-full gap-8"');
    expect(builderMarkup).toContain('data-document-presentation="material"');
    const participantMarkup = renderToStaticMarkup(createElement(SessionMaterialPreviewContent, { blocks, fullWidth: true }));
    expect(participantMarkup).toContain('class="grid w-full gap-8"');
    expect(participantMarkup).toContain("max-w-[1100px]");
    expect(participantMarkup).not.toContain("scrollIntoView");
  });

  it("supports an external page-count row without changing the page navigation controls", () => {
    const markup = renderToStaticMarkup(createElement(SessionMaterialPreviewContent, { blocks: [page("p1", "First", "Body"), page("p2", "Second", "Next")], pageCountPlacement: "external", onPageChange: vi.fn() }));
    expect(markup).not.toContain("Page 1 of 2");
    expect(markup).toContain('aria-label="Page navigation"');
    expect(markup).toContain(">Previous Page</button>");
    expect(markup).toContain(">Next Page</button>");
  });

  it("moves through staged Pages by stable key without changing staged content", () => {
    const staged = [page("p1", "First", "First body"), page("p2", "Second", "Second body")];
    const original = structuredClone(staged);
    const secondPage = sessionPreviewTargetPage(staged, null, 1);
    expect(secondPage).toBe("p2");
    expect(sessionPreviewTargetPage(staged, secondPage, -1)).toBe("p1");
    expect(sessionPreviewTargetPage(staged, secondPage, 1)).toBeNull();
    expect(staged).toEqual(original);
  });

  it("reports Previous/Next availability at the first, middle, and last Page", () => {
    const staged = [page("p1", "First", "First body"), page("p2", "Second", "Second body"), page("p3", "Third", "Third body")];
    expect(sessionPreviewPagePosition(staged, null)).toEqual({ index: 0, pageNumber: 1, canPrevious: false, canNext: true });
    expect(sessionPreviewPagePosition(staged, "p2")).toEqual({ index: 1, pageNumber: 2, canPrevious: true, canNext: true });
    expect(sessionPreviewPagePosition(staged, "p3")).toEqual({ index: 2, pageNumber: 3, canPrevious: true, canNext: false });
    expect(sessionPreviewPagePosition([], null)).toEqual({ index: 0, pageNumber: 0, canPrevious: false, canNext: false });
  });

  it("keeps Builder Session Material Preview page-by-page with top and bottom navigation", () => {
    const markup = renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab: "material",
      onTabChange: vi.fn(),
      materialBlocks: [page("p1", "First staged page", "First preview body"), page("p2", "Second staged page", "Second preview body")],
      homeworkBlocks: [],
      homeworkPages: [{ id: "homework-page", title: "Draft page", position: 0 }],
    }));

    expect(markup).toContain("Preview sections");
    expect(markup).toContain("Page 1 of 2");
    expect(markup).toContain("First staged page");
    expect(markup).toContain("First preview body");
    expect(markup).not.toContain("Second preview body");
    expect(markup).toContain("Previous Page</button>");
    expect(markup).toContain("Next Page</button>");
    expect(markup).toMatch(/aria-label="Previous Session Material page"[^>]*disabled=""/);
    expect(markup).toContain("Session Material");
    expect(markup).toContain("Homework");
  });

  it("renders saved content from all three workspaces in Preview regardless of the selected preview tab", () => {
    const homeworkBlock = {
      key: "homework-rich", persistedId: "homework-rich", homeworkBlockId: "homework-rich", blockType: "rich_text",
      position: 0, title: "Homework reading", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved Homework body" }] }] },
      url: null, description: null, questionChoices: [], isRequired: true, pageId: "homework-page", sideBySideConfig: null, sideBySideResponseIds: null,
    };
    const preview = (tab: "material" | "homework" | "counselor-material") => renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab, onTabChange: vi.fn(),
      materialBlocks: [page("material-page", "Saved Material", "Saved Session Material body")],
      homeworkBlocks: [homeworkBlock], homeworkPages: [{ id: "homework-page", title: "Saved Homework Page", position: 0 }],
      counselorMaterialPages: [{ id: "counselor-page", title: "Saved Counselor Page", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved Counselor guidance" }] }] } }],
      canPreviewCounselorMaterial: true,
    }));

    expect(preview("material")).toContain("Saved Session Material body");
    expect(preview("homework")).toContain("Saved Homework body");
    expect(preview("counselor-material")).toContain("Saved Counselor guidance");
  });

  it.each([
    ["material", "Session Material", "Saved Material Page", "Saved Material body"],
    ["homework", "Homework", "Saved Homework Page", "Saved Homework body"],
    ["counselor-material", "Counselor Material", "Saved Counselor Page", "Saved Counselor guidance"],
  ] as const)("uses the shared page selector for %s Preview", (tab, label, pageTitle, body) => {
    const markup = renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab, onTabChange: vi.fn(),
      materialBlocks: [page("material-page", "Saved Material Page", "Saved Material body"), page("material-page-two", "Second Material Page", "Second material body")],
      homeworkBlocks: [{ key: "homework-rich", persistedId: "homework-rich", homeworkBlockId: "homework-rich", blockType: "rich_text", position: 0, title: "Reading", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved Homework body" }] }] }, url: null, description: null, questionChoices: [], isRequired: true, pageId: "homework-page", sideBySideConfig: null, sideBySideResponseIds: null }],
      homeworkPages: [{ id: "homework-page", title: "Saved Homework Page", position: 0 }, { id: "homework-page-two", title: "Second Homework Page", position: 1 }],
      counselorMaterialPages: [
        { id: "counselor-page", title: "Saved Counselor Page", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved Counselor guidance" }] }] } },
        { id: "counselor-page-two", title: "Second Counselor Page", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Second counselor guidance" }] }] } },
      ],
      canPreviewCounselorMaterial: true,
    }));

    expect(markup).toContain(`data-preview-page-navigation="${label}"`);
    expect(markup).toContain(`aria-label="Select ${label} page"`);
    expect(markup).toContain(`Page 1: ${pageTitle}`);
    expect(markup).toContain("Page 1 of 2");
    expect(markup).toContain(body);
    expect(markup).not.toContain(`aria-label="${label} Pages"`);
    expect(markup).toContain('class="[overflow-anchor:none]"');
  });

  it("keeps empty sections free of page navigation while preserving their empty messages", () => {
    const material = renderToStaticMarkup(createElement(SessionPreviewTabs, { tab: "material", onTabChange: vi.fn(), materialBlocks: [], homeworkBlocks: [], homeworkPages: [], canPreviewCounselorMaterial: false }));
    const counselor = renderToStaticMarkup(createElement(SessionPreviewTabs, { tab: "counselor-material", onTabChange: vi.fn(), materialBlocks: [], homeworkBlocks: [], homeworkPages: [], counselorMaterialPages: [], canPreviewCounselorMaterial: true }));
    expect(material).toContain("No Session Material yet.");
    expect(material).not.toContain("data-preview-page-navigation");
    expect(counselor).toContain("No Counselor Material pages in this draft.");
    expect(counselor).not.toContain("data-preview-page-navigation");
  });

  it("does not present failed Homework loading as an empty Homework draft", () => {
    const markup = renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab: "homework", onTabChange: vi.fn(), materialBlocks: [], homeworkBlocks: [], homeworkPages: [], homeworkPreviewUnavailable: true,
    }));
    expect(markup).toContain("Homework preview could not be loaded. Please try again.");
    expect(markup).not.toContain("No homework content yet.");
  });

  it("keeps Counselor Material preview content behind its authoring-only capability", () => {
    const privatePages = [{ id: "private-page", title: "Private counselor guidance", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Never visible to Couples" }] }] } }];
    const adminMarkup = renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab: "counselor-material", onTabChange: vi.fn(), materialBlocks: [], homeworkBlocks: [], homeworkPages: [],
      counselorMaterialPages: privatePages, canPreviewCounselorMaterial: true,
    }));
    const participantMarkup = renderToStaticMarkup(createElement(SessionPreviewTabs, {
      tab: "material", onTabChange: vi.fn(), materialBlocks: [], homeworkBlocks: [], homeworkPages: [],
      counselorMaterialPages: privatePages, canPreviewCounselorMaterial: false,
    }));

    expect(adminMarkup).toContain("Private counselor guidance");
    expect(adminMarkup).toContain("Never visible to Couples");
    expect(participantMarkup).not.toContain("Counselor Material");
    expect(participantMarkup).not.toContain("Never visible to Couples");
  });

  it("accepts the Couple view's controlled page key and reports the selected Page", () => {
    const markup = renderToStaticMarkup(createElement(SessionMaterialPreviewContent, {
      blocks: [page("p1", "First", "First body"), page("p2", "Second", "Second body")],
      selectedPageKey: "p2",
      pageCountPlacement: "external",
    }));
    expect(markup).toContain("Second body");
    expect(markup).not.toContain("First body");
    expect(markup).toContain("Previous Page</button>");
    expect(markup).toMatch(/disabled=""[^>]*>Next Page/);
  });

  it("omits the Rich Text title heading when blank while retaining the authored Page heading/content", () => {
    const untitledPage = { ...page("p1", "  ", "Page heading in authored content"), richTextContent: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Page heading in authored content" }] }] } };
    const markup = render([untitledPage]);
    expect(markup).not.toMatch(/<h2[^>]*><\/h2>/);
    expect(markup).not.toContain("<h2 class=");
    expect(markup).toContain("Page heading in authored content");
    expect(markup).toContain('aria-label="Session Material Page"');
  });

  it("renders Resources separately even without Pages and shares the Homework Video / Link presentation", () => {
    const markup = render([resource("r1", "Staged resource")]);
    expect(markup).toContain("Resources");
    expect(markup).toContain("Staged resource");
    expect(markup).toContain("Staged resource description");
    expect(markup).toContain('href="https://example.com/resource"');
    expect(markup).toContain("Open Link");
    expect(markup).not.toMatch(/<p[^>]*>https:\/\/example\.com\/resource<\/p>/);
    expect(markup).not.toContain("Page 1 of");
    expect(render([])).toContain("No Session Material yet.");
  });
});
