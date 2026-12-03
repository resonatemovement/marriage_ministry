import { describe, expect, it } from "vitest";

import { counselorMaterialHasUnpublishedChanges, counselorMaterialIsDirty, counselorMaterialPublishError, emptyCounselorMaterialState, reorderCounselorMaterialPage, type CounselorMaterialPage } from "./counselor-material-model";

const page = (id: string, title: string, text: string): CounselorMaterialPage => ({
  id,
  title,
  richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
});

describe("Counselor Material authoring model", () => {
  it("allows incomplete drafts but requires titled, non-empty pages for publication", () => {
    expect(counselorMaterialPublishError(emptyCounselorMaterialState)).toContain("Add at least one");
    expect(counselorMaterialPublishError({ ...emptyCounselorMaterialState, pages: [page("1", "", "body")] })).toContain("title");
    expect(counselorMaterialPublishError({ ...emptyCounselorMaterialState, pages: [page("1", "Page", "")] })).toContain("content");
    expect(counselorMaterialPublishError({ ...emptyCounselorMaterialState, pages: [page("1", "Page", "Counselor-only guidance")] })).toBeNull();
  });

  it("tracks page edits and reorders without replacing page identities or content", () => {
    const first = page("page-1", "One", "First body");
    const second = page("page-2", "Two", "Second body");
    const baseline = { ...emptyCounselorMaterialState, pages: [first, second] };
    const reordered = reorderCounselorMaterialPage(baseline.pages, "page-2", -1);
    expect(reordered.map(({ id }) => id)).toEqual(["page-2", "page-1"]);
    expect(reordered[0]).toEqual(second);
    expect(counselorMaterialIsDirty({ ...baseline, pages: reordered }, baseline)).toBe(true);
    expect(reorderCounselorMaterialPage(baseline.pages, "page-1", -1)).toBe(baseline.pages);
  });

  it("compares published output while ignoring generated page IDs and JSON object key order", () => {
    const published = page("generated-id-one", "Page", "Text");
    const equivalent = { ...page("generated-id-two", "Page", "Text"), richTextContent: {
      content: [{ content: [{ text: "Text", type: "text" }], type: "paragraph" }], type: "doc",
    } };
    const state = { ...emptyCounselorMaterialState, publishedVersionNumber: 3, pages: [equivalent], publishedPages: [published] };
    expect(counselorMaterialHasUnpublishedChanges(state)).toBe(false);
  });

  it("enables publication for meaningful changes and disables it after reverting", () => {
    const publishedPages = [page("page-1", "Page", "Original")];
    const published = { ...emptyCounselorMaterialState, publishedVersionNumber: 2, pages: publishedPages, publishedPages };
    const changedBody = { ...published, pages: [page("page-1", "Page", "Changed")] };
    const changedFormatting = { ...published, pages: [{ ...publishedPages[0], richTextContent: {
      type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Original", marks: [{ type: "bold" }] }] }],
    } }] };
    const changedTitle = { ...published, pages: [page("page-1", "Renamed", "Original")] };
    const addedPage = { ...published, pages: [...publishedPages, page("page-2", "Next", "More")] };
    const reordered = { ...published, pages: [page("page-2", "Next", "More"), ...publishedPages] };
    expect(counselorMaterialHasUnpublishedChanges(changedBody)).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges(changedFormatting)).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges(changedTitle)).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges(addedPage)).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges(reordered)).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges({ ...changedBody, pages: publishedPages })).toBe(false);
    expect(counselorMaterialHasUnpublishedChanges({ ...emptyCounselorMaterialState, pages: publishedPages })).toBe(true);
  });

  it("treats a color-only Rich Text change as publishable and a restored published color as unchanged", () => {
    const publishedPage: CounselorMaterialPage = {
      ...page("published", "Page", "Text"),
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Text" }] }] },
    };
    const coloredPage: CounselorMaterialPage = {
      ...publishedPage,
      richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Text", marks: [{ type: "textColor", attrs: { color: "ocean" } }] }] }] },
    };
    const baseline = { ...emptyCounselorMaterialState, publishedVersionNumber: 1, pages: [publishedPage], publishedPages: [publishedPage] };

    expect(counselorMaterialHasUnpublishedChanges({ ...baseline, pages: [coloredPage] })).toBe(true);
    expect(counselorMaterialHasUnpublishedChanges({ ...baseline, pages: [publishedPage] })).toBe(false);
  });
});
