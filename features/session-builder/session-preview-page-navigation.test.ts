import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

import { SessionPreviewPageNavigation, adjacentPreviewPageId, previewPagePosition } from "./session-preview-page-navigation";

const pages = [
  { id: "one", title: "First page" },
  { id: "two", title: "A long second page title that remains readable" },
  { id: "three", title: "Final page" },
];

describe("shared Session Builder Preview page navigation", () => {
  it("uses a valid first page if the previously selected draft page was removed", () => {
    expect(previewPagePosition(pages, "missing")).toEqual({ index: 0, page: pages[0], canPrevious: false, canNext: true });
    expect(previewPagePosition([], "missing")).toEqual({ index: 0, page: null, canPrevious: false, canNext: false });
  });

  it("navigates only to adjacent authored pages and reports boundary state", () => {
    expect(adjacentPreviewPageId(pages, "one", -1)).toBeNull();
    expect(adjacentPreviewPageId(pages, "one", 1)).toBe("two");
    expect(adjacentPreviewPageId(pages, "two", 1)).toBe("three");
    expect(adjacentPreviewPageId(pages, "three", 1)).toBeNull();
    expect(previewPagePosition(pages, "three")).toMatchObject({ index: 2, canPrevious: true, canNext: false });
  });

  it("renders page options in authored order with accessible controls and responsive classes", () => {
    const onSelect = vi.fn();
    const markup = renderToStaticMarkup(createElement(SessionPreviewPageNavigation, {
      pages, selectedPageId: "two", label: "Homework", onSelect,
    }));

    expect(markup).toContain('aria-label="Previous Homework page"');
    expect(markup).toContain('aria-label="Select Homework page"');
    expect(markup).toContain('aria-label="Next Homework page"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain("Page 2 of 3");
    expect(markup).toContain("Page 1: First page");
    expect(markup).toContain("Page 2: A long second page title that remains readable");
    expect(markup).toContain("Page 3: Final page");
    expect(markup.indexOf("Page 1: First page")).toBeLessThan(markup.indexOf("Page 2: A long second page title"));
    expect(markup).toContain("grid-cols-[minmax(0,1fr)_auto]");
    expect(markup).toContain('data-select-value="two"');
  });

  it("disables both arrow actions for a single available page and omits controls for an empty section", () => {
    const single = renderToStaticMarkup(createElement(SessionPreviewPageNavigation, {
      pages: [{ id: "only", title: "Only page" }], selectedPageId: "only", label: "Counselor Material", onSelect: vi.fn(),
    }));
    expect(single).toMatch(/aria-label="Previous Counselor Material page"[^>]*disabled=""/);
    expect(single).toMatch(/aria-label="Next Counselor Material page"[^>]*disabled=""/);
    expect(single).toContain("Page 1 of 1");
    expect(renderToStaticMarkup(createElement(SessionPreviewPageNavigation, { pages: [], selectedPageId: null, label: "Session Material", onSelect: vi.fn() }))).toBe("");
  });
});
