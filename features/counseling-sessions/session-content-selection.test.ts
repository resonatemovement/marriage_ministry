import { describe, expect, it } from "vitest";
import type { SessionContentOption } from "./model";
import { hasAutomaticallyIncludedSessionResources, recommendedSessionContentIds, selectableSessionMaterialPages, sessionContentListNeedsScroll, toggleSessionContentId } from "./session-content-selection";

const content: SessionContentOption[] = [
  { id: "page-one", blockType: "rich_text", position: 0, label: "Welcome", resourceCategory: null, isRecommended: true },
  { id: "resource-one", blockType: "library_resource", position: 1, label: "Guide", resourceCategory: "document", isRecommended: false },
  { id: "page-two", blockType: "rich_text", position: 2, label: "Practice", resourceCategory: null, isRecommended: true },
];

describe("selective Session content state", () => {
  it("scrolls only when the list contains more than four items", () => {
    expect(sessionContentListNeedsScroll(4)).toBe(false);
    expect(sessionContentListNeedsScroll(5)).toBe(true);
    expect(sessionContentListNeedsScroll(8)).toBe(true);
  });

  it("starts and restores only recommended Pages in authored order", () => {
    expect(recommendedSessionContentIds(content)).toEqual(["page-one", "page-two"]);
  });

  it("keeps only Pages selectable and identifies all non-Page resources as automatic", () => {
    expect(selectableSessionMaterialPages(content).map((item) => item.id)).toEqual(["page-one", "page-two"]);
    expect(hasAutomaticallyIncludedSessionResources(content)).toBe(true);
    expect(hasAutomaticallyIncludedSessionResources(selectableSessionMaterialPages(content))).toBe(false);
  });

  it("does not treat a recommended Resource as a default Page selection", () => {
    const recommendedResource = content.map((item) => ({ ...item, isRecommended: item.blockType !== "rich_text" }));
    expect(recommendedSessionContentIds(recommendedResource)).toEqual([]);
  });

  it("preserves an intentional zero-default selection", () => {
    expect(recommendedSessionContentIds(content.map((item) => ({ ...item, isRecommended: false })))).toEqual([]);
  });

  it("adds, removes, and de-duplicates selected stable block IDs", () => {
    expect(toggleSessionContentId(["page-one"], "resource-one", true)).toEqual(["page-one", "resource-one"]);
    expect(toggleSessionContentId(["page-one", "resource-one"], "page-one", false)).toEqual(["resource-one"]);
    expect(toggleSessionContentId(["page-one"], "page-one", true)).toEqual(["page-one"]);
  });
});
