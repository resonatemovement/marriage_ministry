import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { DashboardMetric } from "@/features/dashboard/data";
import { MetricCard } from "./metric-card";

describe("Admin dashboard metric navigation", () => {
  it("keeps card navigation and the accessible description trigger as independent controls", () => {
    const metric: DashboardMetric = { label: "Active Couples", value: 5, valueLabel: "couples", detail: "Current Case status: Active", href: "/people?filter=couples&caseStatus=active", tone: "blue" };
    const markup = renderToStaticMarkup(createElement(MetricCard, { metric }));

    expect(markup).toContain('aria-label="View Active Couples"');
    expect(markup).toContain('aria-label="Show Active Couples description"');
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('href="/people?filter=couples&amp;caseStatus=active"');
    expect(markup).toContain("min-h-24");
    expect((markup.match(/<a\b/g) ?? [])).toHaveLength(1);
    expect((markup.match(/<button\b/g) ?? [])).toHaveLength(1);
    expect(markup.indexOf("</a>")).toBeLessThan(markup.indexOf("<button"));
  });

  it("subtly highlights positive New Intake counts using existing danger tokens", () => {
    const metric: DashboardMetric = { label: "New Intake Requests", value: 2, valueLabel: "Intake Requests", detail: "Current Intake Request status: Ready for Review", href: "/intake-requests?status=ready_for_review", tone: "coral" };
    const markup = renderToStaticMarkup(createElement(MetricCard, { metric }));
    expect(markup).toContain("border-danger-strong/30");
    expect(markup).toContain("text-danger-strong");
    expect(markup).toContain("Show New Intake Requests description");
  });
});
