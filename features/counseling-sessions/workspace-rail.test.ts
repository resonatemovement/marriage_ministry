import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/ui/collapsible", () => ({
  Collapsible: ({ children, className }: { children: ReactNode; className?: string }) => createElement("section", { className }, children),
  CollapsibleTrigger: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("button", props, children),
  CollapsibleContent: ({ children, className }: { children: ReactNode; className?: string }) => createElement("div", { className }, children),
}));

import { CoachCounselorsRail } from "./workspace-rail";
import type { OversightTeamNode } from "./oversight-rail-queries";

const counselor: OversightTeamNode = {
  id: "counselor-team",
  name: "John & Stacy Wu",
  campus: "Fremont",
  href: "/workspace/counselors/counselor-team",
  role: "Counselor",
  cases: [{ teamId: "counselor-team", teamName: "John & Stacy Wu", caseId: "case-1", coupleId: "couple-1", coupleName: "James & Ann", caseStatus: "active", sessionProgress: "Session 2 of 8", nextMeetingAt: null, homeworkStatus: "Complete" }],
  children: [],
};

describe("Coach Counselor drilldown", () => {
  it("keeps the team link, assigned Couple, and progress in a compact expandable row", () => {
    const markup = renderToStaticMarkup(createElement(CoachCounselorsRail, { counselors: [counselor] }));
    expect(markup).toContain('href="/workspace/counselors/counselor-team"');
    expect(markup).toContain("John &amp; Stacy Wu");
    expect(markup).toContain("James &amp; Ann");
    expect(markup).toContain("Session 2 of 8");
    expect(markup).not.toContain("rounded-lg border border-border bg-white");
    expect(markup).toContain("divide-y divide-border");
  });
});
