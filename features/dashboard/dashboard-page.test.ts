import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const campusOversightFixture = vi.hoisted(() => ({
  campusIds: ["hayward"],
  teams: [
    { team_id: "coach-1", team_type: "coach_team", campus_id: "hayward" },
    { team_id: "counselor-1", team_type: "counselor_team", campus_id: "hayward" },
  ],
  rows: [
    { couple_group_id: "couple-1" },
    { couple_group_id: "couple-1" },
    { couple_group_id: "couple-2" },
    { couple_group_id: "couple-3" },
  ],
}));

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
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCurrentCampusLeadOversight: async () => campusOversightFixture, campusOversightProgression: () => null }));
vi.mock("@/features/campus-lead/campus-team-count-tiles", () => ({ CampusTeamCountTiles: ({ coupleCount }: { coupleCount: number }) => createElement("section", { "data-dashboard-section": "Across Your Campuses", "data-couple-count": coupleCount }) }));
vi.mock("@/features/campus-lead/campus-team-availability-tiles", () => ({ CampusTeamAvailabilityTiles: () => createElement("section", { "data-dashboard-section": "Campus Team Availability Counts" }) }));
vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: ({ adminList = false, campusIds = [] }: { adminList?: boolean; campusIds?: string[] }) => createElement("i", { "data-admin-realtime": adminList, "data-campus-realtime": campusIds.join(",") }) }));
vi.mock("@/features/workspace/welcome-experience", () => ({ WelcomeExperience: () => null }));
vi.mock("@/features/workspace/welcome-preferences-query", () => ({ getFirstLoginWelcome: async () => null }));

import { DashboardPage } from "./dashboard-page";
import type { AuthenticatedIdentity } from "@/lib/auth/session";

describe("shared Dashboard sections", () => {
  it("keeps all approved Dashboard sections, unassigned navigation, and no Assignment Queue slot", async () => {
    const identity = { id: "admin-profile", displayName: "Admin", roles: ["admin"], workspaces: ["admin"] } as AuthenticatedIdentity;
    const markup = renderToStaticMarkup(await DashboardPage({ identity }));

    expect(markup).toContain('data-dashboard-metric="Unassigned Couples"');
    expect(markup).toContain('data-dashboard-metric="New Intake Requests"');
    expect(markup).toContain('data-href="/intake-requests?status=ready_for_review"');
    expect(markup).toContain('data-href="/people?filter=couples&amp;caseStatus=unassigned"');
    expect(markup).toContain('data-dashboard-section="Needs Attention"');
    expect(markup).toContain('data-dashboard-section="Team Availability"');
    expect(markup).toContain('data-dashboard-section="Ministry Progression Counseling Sessions"');
    expect(markup).toContain('data-dashboard-metric="Active Couples"');
    expect(markup).toContain('data-dashboard-metric="Under Review Intakes"');
    expect(markup).toContain('data-dashboard-metric="Completed Couples"');
    expect(markup).toContain('data-admin-realtime="true"');
    expect(markup).toContain("grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-5");
    expect(markup).not.toContain("Upcoming Activity");
    expect(markup).not.toContain("Next operational checkpoints");
    expect(markup).not.toContain("Assignment Queue");
    expect(markup).not.toContain("Assignment queue");
    expect(markup.indexOf('data-dashboard-metric="New Intake Requests"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Under Review Intakes"'));
    expect(markup.indexOf('data-dashboard-metric="Under Review Intakes"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Unassigned Couples"'));
    expect(markup.indexOf('data-dashboard-metric="Unassigned Couples"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Active Couples"'));
    expect(markup.indexOf('data-dashboard-metric="Active Couples"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Completed Couples"'));
  });

  it("preserves the full shared Dashboard for Super Admin identities", async () => {
    const identity = { id: "super-admin-profile", displayName: "Super Admin", roles: ["super_admin"], workspaces: ["admin"] } as AuthenticatedIdentity;
    const markup = renderToStaticMarkup(await DashboardPage({ identity }));
    expect(markup).toContain('aria-label="Ministry-wide Dashboard"');
    expect(markup).toContain('data-dashboard-section="Needs Attention"');
    expect(markup).toContain('data-dashboard-section="Team Availability"');
    expect(markup).toContain('data-dashboard-section="Ministry Progression Counseling Sessions"');
    expect(markup).toContain('data-dashboard-metric="Unassigned Couples"');
    expect(markup).toContain('data-admin-realtime="true"');
  });

  it("orders Campus Lead metrics, keeps Needs Attention before Across Your Campuses, and retains progression", async () => {
    const identity = { id: "lead-profile", displayName: "Campus Lead", roles: ["campus_lead"], workspaces: ["campus_lead"] } as AuthenticatedIdentity;
    const markup = renderToStaticMarkup(await DashboardPage({ identity }));
    expect(markup).toContain('data-dashboard-section="Across Your Campuses"');
    expect(markup).toContain('data-couple-count="3"');
    expect(markup).toContain('data-dashboard-section="Campus Team Availability Counts"');
    expect(markup).toContain("Campus-wide current Case oversight");
    expect(markup).toContain('data-campus-realtime="hayward"');
    expect(markup.indexOf('data-dashboard-metric="New Intake Requests"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Under Review Intakes"'));
    expect(markup.indexOf('data-dashboard-metric="Under Review Intakes"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Unassigned Couples"'));
    expect(markup.indexOf('data-dashboard-metric="Unassigned Couples"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Active Couples"'));
    expect(markup.indexOf('data-dashboard-metric="Active Couples"')).toBeLessThan(markup.indexOf('data-dashboard-metric="Completed Couples"'));
    expect(markup.indexOf('data-dashboard-section="Needs Attention"')).toBeLessThan(markup.indexOf('data-dashboard-section="Across Your Campuses"'));
    expect(markup).not.toContain("xl:grid-cols-[minmax(0,2fr)_minmax(21rem,1fr)]");
    expect(markup.indexOf('data-dashboard-section="Campus Team Availability Counts"')).toBeLessThan(markup.indexOf('data-dashboard-section="Ministry Progression Counseling Sessions"'));
    expect(markup).toContain('data-href="/people?filter=couples&amp;caseStatus=unassigned"');
    expect(markup).toContain('data-href="/people?filter=couples&amp;caseStatus=active"');
    expect(markup).toContain('data-href="/intake-requests?status=under_review"');
    expect(markup).toContain('data-href="/people?filter=couples&amp;caseStatus=finished"');
  });
});
