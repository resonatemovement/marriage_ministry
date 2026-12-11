import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import { clearSearchHref, ClearableSearchInput } from "./clearable-search-input";
import { Input } from "./input";
import { Select, SelectTrigger } from "./select";

describe("shared clearable search field", () => {
  it("renders a labeled, keyboard-operable clear button only for nonempty text", () => {
    const filled = renderToStaticMarkup(createElement(ClearableSearchInput, { label: "Search requests", initialValue: "Rivera", placeholder: "Search name or email" }));
    const empty = renderToStaticMarkup(createElement(ClearableSearchInput, { label: "Search requests", placeholder: "Search name or email" }));

    expect(filled).toContain('name="q"');
    expect(filled).toContain('value="Rivera"');
    expect(filled).toContain('type="button"');
    expect(filled).toContain('aria-label="Clear search requests"');
    expect(filled).toContain("size-9");
    expect(empty).not.toContain("Clear search requests");
    expect(filled).toContain("pl-10");
    expect(filled).toContain("pr-11");
  });

  it("shows the same icon and clear control for a live controlled search", () => {
    const markup = renderToStaticMarkup(createElement(ClearableSearchInput, { label: "Search resources", value: "guide", onValueChange: vi.fn(), placeholder: "Search resources..." }));
    expect(markup).toContain('value="guide"');
    expect(markup).toContain('aria-label="Clear search resources"');
    expect(markup).toContain('type="button"');
  });

  it("removes applied text search while preserving active and selected filters", () => {
    expect(clearSearchHref("https://example.test/intake-requests?view=open&status=under_review&q=Rivera&extra=keep", [
      ["view", "added"], ["status", "ready_for_review"], ["q", "draft"],
    ])).toBe("/intake-requests?view=added&status=ready_for_review&extra=keep");
    expect(clearSearchHref("https://example.test/people?filter=counselors&q=John&caseStatus=active", [
      ["filter", "counselors"], ["q", "John"],
    ])).toBe("/people?filter=counselors&caseStatus=active");
  });

  it("uses the same visible, restrained focus treatment for Input and Select", () => {
    const input = renderToStaticMarkup(createElement(Input));
    const select = renderToStaticMarkup(createElement(Select, null, createElement(SelectTrigger)));
    for (const markup of [input, select]) {
      expect(markup).toContain("border-border");
      expect(markup).toContain("rounded-md");
      expect(markup).toContain("focus-visible:border-brand-secondary");
      expect(markup).toContain("focus-visible:ring-2");
      expect(markup).toContain("focus-visible:ring-brand-secondary/20");
    }
  });
});
