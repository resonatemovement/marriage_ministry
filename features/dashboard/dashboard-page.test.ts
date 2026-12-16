import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/dashboard/attention-panel", () => ({ AttentionPanel: () => createElement("section", { "data-dashboard-section": "Needs Attention" }) }));
vi.mock("@/components/dashboard/team-availability-carousel", () => ({ TeamAvailabilityCarousel: () => createElement("section", { "data-dashboard-section": "Team Availability" }) }));
vi.mock("@/components/dashboard/dashboard-header", () => ({ DashboardHeader: () => null }));
vi.mock("@/components/dashboard/metric-card", () => ({ MetricCard: ({ metric }: { metric: { label: string; href: string | null } }) => createElement("section", { "data-dashboard-metric": metric.label, "data-href": metric.href }) }));
vi.mock("@/components/dashboard/workflow-panel", () => ({ WorkflowPanel: ({ campusScope }: { campusScope?: boolean }) => createElement("section", { "data-dashboard-section": "Ministry Progression Counseling Sessions" }, campusScope ? "Campus-wide current Case oversight" : null) }));
vi.mock("@/features/dashboard/queries", () => ({
  getDashboardAttentionItems: async () => ({ items: [], error: null }),
  getAdminDashboardCounts: async () => ({ counts: null, error: "unavailable" }),
  getCampusLeadDashboardCounts: async () => ({ counts: null, error: "unavailable" }),
  getDashboardCounselingProgression: async () => ({ progression: null, error: "unavailable" }),
}));
vi.mock("@/features/dashboard/team-availability-queries", () => ({ getDashboardTeamAvailability: async () => ({ teams: [], error: null }) }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCurrentCampusLeadOversight: async () => ({ campusIds: [], teams: [], rows: [] }), campusOversightProgression: () => null }));
vi.mock("@/features/campus-lead/campus-team-count-tiles", () => ({ CampusTeamCountTiles: () => createElement("section", { "data-dashboard-section": "Campus-wide Coach and Counselor Teams" }) }));
vi.mock("@/features/campus-lead/campus-team-availability-tiles", () => ({ CampusTeamAvailabilityTiles: () => createElement("section", { "data-dashboard-section": "Campus Team Availability Counts" }) }));
vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: () => null }));

import { DashboardPage } from "./dashboard-page";
import type { AuthenticatedIdentity } from "@/lib/auth/session";

describe("shared Dashboard sections", () => {
  it("keeps all approved Dashboard sections, unassigned navigation, and no Assignment Queue slot", async () => {
    const identity = { id: "admin-profile", displayName: "Admin", roles: ["admin"], workspaces: ["admin"] } as AuthenticatedIdentity;
    const markup = renderToStaticMarkup(await DashboardPage({ identity }));

    expect(markup).toContain('data-dashboard-metric="Unassigned Couples"');
    expect(markup).toContain('data-href="/people?filter=couples&amp;caseStatus=unassigned"');
    expect(markup).toContain('data-dashboard-section="Needs Attention"');
    expect(markup).toContain('data-dashboard-section="Team Availability"');
    expect(markup).toContain('data-dashboard-section="Ministry Progression Counseling Sessions"');
    expect(markup).toContain('data-dashboard-metric="Active Couples"');
    expect(markup).toContain('data-dashboard-metric="Under Review Intakes"');
    expect(markup).toContain('data-dashboard-metric="Completed Couples"');
    expect(markup).not.toContain("Upcoming Activity");
    expect(markup).not.toContain("Next operational checkpoints");
    expect(markup).not.toContain("Assignment Queue");
    expect(markup).not.toContain("Assignment queue");
  });

  it("keeps campus team totals and restores eligible Team Availability for Campus Leads", async () => {
    const identity = { id: "lead-profile", displayName: "Campus Lead", roles: ["campus_lead"], workspaces: ["campus_lead"] } as AuthenticatedIdentity;
    const markup = renderToStaticMarkup(await DashboardPage({ identity }));
    expect(markup).toContain('data-dashboard-section="Campus-wide Coach and Counselor Teams"');
    expect(markup).toContain('data-dashboard-section="Campus Team Availability Counts"');
    expect(markup).toContain("Campus-wide current Case oversight");
    expect(markup.indexOf('data-dashboard-section="Needs Attention"')).toBeLessThan(markup.indexOf('data-dashboard-section="Campus-wide Coach and Counselor Teams"'));
    expect(markup.indexOf('data-dashboard-section="Campus Team Availability Counts"')).toBeLessThan(markup.indexOf('data-dashboard-section="Ministry Progression Counseling Sessions"'));
    expect(markup).toContain("xl:grid-cols-[minmax(0,2fr)_minmax(21rem,1fr)]");
  });
});
