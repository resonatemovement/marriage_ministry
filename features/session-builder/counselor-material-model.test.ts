import { describe, expect, it } from "vitest";

import { counselorMaterialIsDirty, counselorMaterialPublishError, emptyCounselorMaterialState, reorderCounselorMaterialPage, type CounselorMaterialPage } from "./counselor-material-model";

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
});
