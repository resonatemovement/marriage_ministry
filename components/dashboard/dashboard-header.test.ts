import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/shared/global-actions", () => ({
  GlobalActions: () => createElement("div", { "data-dashboard-actions": "true" }, "Actions"),
}));

import { DashboardHeader } from "./dashboard-header";

describe("Dashboard header layout exception", () => {
  it("keeps a full-width surface with title and actions aligned to the shared gutters", () => {
    const markup = renderToStaticMarkup(createElement(DashboardHeader, { scope: "ministry" }));
    expect(markup).toContain('<header class="border-b border-border bg-surface"><div class="flex min-h-18 items-center justify-between gap-4 py-3 lg:min-h-24 px-5 sm:px-8 lg:px-10">');
    expect(markup).toContain("Ministry-wide overview");
    expect(markup).toContain('data-dashboard-actions="true"');
    expect(markup).not.toContain('header class="flex min-h-18');
  });
});
