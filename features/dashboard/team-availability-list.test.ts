import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
import { TeamAvailabilityList } from "./team-availability-list";

const teams = [
  { id: "coach-id", name: "Fremont Coach Team", role: "Coach" as const, campus: "Fremont", acceptingNewCouples: true, coupleCount: 1 },
  { id: "counselor-id", name: "Oakland Counselor Team", role: "Counselor" as const, campus: "Oakland", acceptingNewCouples: false, coupleCount: 3 },
];

describe("Team Availability list", () => {
  it("renders the default accepting, zero-Couple filter and clickable list rows", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityList, { teams, view: "available", search: "" }));
    expect(html).toContain('aria-label="Team availability filters"');
    expect(html).toContain('href="/dashboard/team-availability"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("bg-surface-muted p-1");
    expect(html).toContain("Accepting · 0 Couples");
    expect(html).toContain("No teams match these filters");
    expect(html).toContain('aria-label="Search teams"');
    expect(html).not.toContain('aria-label="Clear search teams"');
    expect(html).not.toContain("Fremont Coach Team");
  });

  it("renders All Teams with a dedicated Couple count and context-preserving detail links", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityList, { teams, view: "all", search: "Fremont" }));
    expect(html).toContain('href="/dashboard/team-availability?view=all&amp;q=Fremont"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/people/coach-id?from=team-availability&amp;returnTo=%2Fdashboard%2Fteam-availability%3Fview%3Dall%26q%3DFremont"');
    expect(html).toContain("Fremont Coach Team");
    expect(html).toContain("1 Couple");
    expect(html).toContain('aria-label="Clear search teams"');
    expect(html).not.toContain("Oakland Counselor Team");
  });

  it("shows an authorization-safe unavailable state", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityList, { teams: null, view: "all", search: "", error: true }));
    expect(html).toContain("Team Availability is temporarily unavailable");
    expect(html).not.toContain("No teams match these filters");
  });
});
