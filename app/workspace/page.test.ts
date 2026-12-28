import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ workspace: "campus_lead" as "admin" | "campus_lead" | "coach" | "counselor" | "couple", roles: ["campus_lead"] as string[], isImpersonating: false, emptyRelationships: false, welcomeVisible: false }));
const getCoupleWorkspaceData = vi.hoisted(() => vi.fn(async () => ({ coupleName: "Alex & Jordan" })));
const getAdminDashboardCounts = vi.hoisted(() => vi.fn(async () => ({ counts: { unassignedCouples: 2, activeCouples: 5, pendingFinalCouples: 0, completedCouples: 1, currentCases: 9, workflow: [] }, error: null })));
const getMyCounselingTeamAvailability = vi.hoisted(() => vi.fn(async () => ({ teamId: "team", acceptingNewCouples: true })));
const hierarchyLoaders = vi.hoisted(() => ({ campus: vi.fn(async (campusIds: string[]) => ({ campuses: campusIds.map((id) => ({ id, name: id, campusLeads: [], coaches: [] })) })), workspace: vi.fn(async () => ({ campuses: [] })) }));

vi.mock("@/lib/auth/session", () => ({ requireActiveWorkspace: vi.fn(async () => ({ identity: { id: "profile", displayName: "Campus Lead", roles: state.roles, workspaces: state.roles.includes("super_admin") ? ["coach", "admin"] : [state.workspace], isImpersonating: state.isImpersonating }, workspace: state.workspace })) }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => createElement("div", { "data-shell": "workspace" }, children) }));
vi.mock("@/features/counseling-sessions/queries", () => ({ getCounselingSessionCards: vi.fn(async () => []) }));
vi.mock("@/features/counseling-sessions/team-availability", () => ({ getMyCounselingTeamAvailability }));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentCoachCounselors: vi.fn(async () => state.emptyRelationships ? [] : [{ id: "counselor", name: "John & Stacy Wu", campus: "Oakland" }]), getCurrentWorkspaceRealtimeTeamIds: vi.fn(async (workspace: string) => [`${workspace}-team`]), getCurrentWorkspaceTeamRelationships: vi.fn(async (workspace: string) => state.emptyRelationships ? [] : [{ id: `${workspace}-lead`, name: "Campus Lead Team", campus: "Oakland", relationshipType: "campus_lead" }, ...(workspace === "counselor" ? [{ id: "coach", name: "Coach Team", campus: "Oakland", relationshipType: "coach" }] : [])]) }));
vi.mock("@/features/counseling-sessions/oversight-rail-queries", () => ({ getCoachCounselorNodes: vi.fn(async () => state.emptyRelationships ? [] : [{ id: "counselor" }]), getCampusLeadCoachNodes: vi.fn(async () => [{ id: "coach", name: "Coach Team", campus: "Oakland", href: "/workspace/coaches/coach", role: "Coach", cases: [], children: [] }]) }));
vi.mock("@/features/people/operational-hierarchy-queries", () => ({ getOperationalHierarchy: hierarchyLoaders.campus, getCurrentWorkspaceOperationalHierarchy: hierarchyLoaders.workspace }));
vi.mock("@/features/counseling-sessions/sessions-workspace", () => ({ SessionsWorkspace: ({ className, workspaceRail, isCoachWorkspace = false, isCampusLeadWorkspace = false, hierarchy, currentTeamId, readOnly }: { className?: string; workspaceRail?: ReactNode; isCoachWorkspace?: boolean; isCampusLeadWorkspace?: boolean; hierarchy?: { campuses: unknown[] } | null; currentTeamId?: string; readOnly?: boolean }) => createElement("div", { "data-sessions": "primary", "data-coach-empty-state": isCoachWorkspace, "data-campus-lead-workspace": isCampusLeadWorkspace, "data-has-rail": Boolean(workspaceRail), "data-hierarchy": hierarchy ? "true" : "false", "data-current-team": currentTeamId, "data-read-only": readOnly, className }, "Sessions", workspaceRail) }));
vi.mock("@/features/counseling-sessions/workspace-rail", () => ({ CoachCounselorsRail: ({ counselors }: { counselors: unknown[] }) => createElement("aside", { "data-counselors": counselors.length }, "Counselors"), WorkspaceRelationshipCard: ({ title, relationships, empty }: { title: string; relationships: { name: string }[]; empty: string }) => createElement("aside", { "data-relationships": title, "data-count": relationships.length }, title, relationships.length ? relationships.map(({ name }) => createElement("span", { key: name }, name)) : empty) }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCurrentCampusLeadOversight: vi.fn(async () => ({ campusIds: ["campus"], teams: [{ team_id: "coach", team_type: "coach_team", campus_id: "campus", campus_name: "Oakland", team_name: "Coach Team", active_member_count: 2, active_members: [], pending_invitations: [] }], rows: [{ couple_group_id: "couple-a" }, { couple_group_id: "couple-a" }, { couple_group_id: "couple-b" }] })) }));
vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: ({ campusIds = [], teamIds = [], adminList = false }: { campusIds?: string[]; teamIds?: string[]; adminList?: boolean }) => createElement("i", { "data-campus-realtime": campusIds.join(","), "data-team-realtime": teamIds.join(","), "data-admin-realtime": adminList }) }));
vi.mock("@/features/workspace/workspace-placeholder", () => ({ WorkspacePlaceholder: () => createElement("div", null, "Placeholder") }));
vi.mock("@/features/workspace/welcome-experience", () => ({ WelcomeExperience: () => createElement("section", { "data-welcome": "true" }, "Welcome") }));
vi.mock("@/features/workspace/welcome-preferences-query", () => ({ getFirstLoginWelcome: async () => state.welcomeVisible ? { firstName: "Alex", role: "coach" } : null }));
vi.mock("@/features/couple-workspace/queries", () => ({ getCoupleWorkspaceData }));
const getOptionalCouplePrepareEnrichDocument = vi.hoisted(() => vi.fn(async () => ({ document: null, unavailable: false })));
vi.mock("@/features/prepare-enrich/server", () => ({ getOptionalCouplePrepareEnrichDocument }));
vi.mock("@/features/dashboard/queries", () => ({ getAdminDashboardCounts }));
vi.mock("@/features/couple-workspace/workspace", () => ({ CoupleWorkspace: ({ data, prepareEnrichUnavailable, assessmentProfileId }: { data: { coupleName: string } | null; prepareEnrichUnavailable?: boolean; assessmentProfileId?: string }) => createElement("div", { "data-couple-workspace": "true", "data-assessment-profile": assessmentProfileId }, data?.coupleName, prepareEnrichUnavailable ? "Document details are temporarily unavailable." : null) }));
vi.mock("@/components/dashboard/dashboard-header", () => ({ DashboardHeader: () => null }));
vi.mock("@/components/dashboard/attention-panel", () => ({ AttentionPanel: () => null }));
vi.mock("@/components/dashboard/metric-card", () => ({ MetricCard: ({ metric }: { metric: { label: string } }) => createElement("div", { "data-metric": metric.label }) }));
vi.mock("@/components/dashboard/workflow-panel", () => ({ WorkflowPanel: () => null }));
vi.mock("@/features/dashboard/data", () => ({ dashboardMetrics: () => [
  { label: "Unassigned couples", value: 2, detail: "Unassigned", href: "/people?caseStatus=unassigned", tone: "amber" },
  { label: "Active couples", value: 5, detail: "Active", href: "/people?caseStatus=active", tone: "blue" },
  { label: "Pending final", value: 0, detail: "Pending final", href: "/people?caseStatus=pending_final", tone: "coral" },
  { label: "Completed couples", value: 1, detail: "Finished", href: "/people?caseStatus=finished", tone: "green" },
], dashboardWorkflow: () => [] }));

import WorkspaceRoute from "./page";
import { counselingSessionsGridClassName, counselingSessionsOversightCardsGridClassName, counselingSessionsOversightGridClassName } from "@/features/counseling-sessions/presentation";

describe("Counseling Workspace route", () => {
  beforeEach(() => { vi.clearAllMocks(); state.isImpersonating = false; state.emptyRelationships = false; state.welcomeVisible = false; });

  it("keeps the Campus Lead workspace full-width with hierarchy and no campus count rail", async () => {
    state.workspace = "campus_lead";
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-sessions="primary"');
    expect(markup).toContain('data-campus-lead-workspace="true"');
    expect(markup).toContain('data-has-rail="false"');
    expect(markup).not.toContain('data-coaches=');
    expect(markup).toContain('data-campus-realtime="campus"');
    expect(markup).toContain('data-hierarchy="true"');
    expect(hierarchyLoaders.campus).toHaveBeenCalledWith(["campus"]);
    expect(markup).not.toContain("Search couples");
    expect(counselingSessionsGridClassName).toContain("grid-cols-1");
    expect(counselingSessionsGridClassName).not.toContain("sm:grid-cols-2");
    expect(counselingSessionsGridClassName).not.toContain("grid-cols-3");
    expect(counselingSessionsOversightGridClassName).toContain("md:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]");
    expect(counselingSessionsOversightCardsGridClassName).toContain("auto-rows-fr");
    expect(counselingSessionsOversightCardsGridClassName).not.toContain("xl:grid-cols-2");
  });

  it("keeps Campus Lead View As read-only without mounting a campus mutation subscription", async () => {
    state.workspace = "campus_lead";
    state.isImpersonating = true;
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).not.toContain("data-campus-realtime");
    expect(markup).toContain('data-hierarchy="false"');
    expect(hierarchyLoaders.campus).not.toHaveBeenCalled();
  });

  it("keeps Sessions primary and shows Campus Leads plus supervised Counselors in Coach Workspace", async () => {
    state.workspace = "coach";
    state.roles = ["coach"];
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-sessions="primary"');
    expect(markup).toContain('data-coach-empty-state="true"');
    expect(markup).toContain('data-counselors="1"');
    expect(markup).toContain('data-relationships="Campus Leads"');
    expect(markup).toContain("Campus Lead Team");
    expect(markup).toContain('data-team-realtime="coach-team"');
    expect(markup).toContain('data-hierarchy="true"');
    expect(hierarchyLoaders.workspace).toHaveBeenCalledWith("coach");
  });

  it("mounts the authorized team subscription in Counselor Workspace", async () => {
    state.workspace = "counselor";
    state.roles = ["counselor"];
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-team-realtime="counselor-team"');
    expect(markup).toContain('data-hierarchy="true"');
    expect(hierarchyLoaders.workspace).toHaveBeenCalledWith("counselor");
  });

  it("does not mount a team subscription during View As", async () => {
    state.workspace = "coach";
    state.roles = ["coach"];
    state.isImpersonating = true;
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).not.toContain('data-team-realtime="coach-team"');
  });

  it("keeps the same Coach rail for Coach-only and Coach + Super Admin identities", async () => {
    state.workspace = "coach";
    state.roles = ["coach"];
    const coachOnlyMarkup = renderToStaticMarkup(await WorkspaceRoute({}));
    state.roles = ["coach", "super_admin"];
    const multiRoleMarkup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(coachOnlyMarkup).toContain('data-counselors="1"');
    expect(coachOnlyMarkup).toContain('data-relationships="Campus Leads"');
    expect(multiRoleMarkup).toContain('data-counselors="1"');
    expect(multiRoleMarkup).not.toContain("Admin overview");
  });

  it("keeps Coach and Counselor relationship cards visible when no cases or relationships exist", async () => {
    state.emptyRelationships = true;
    state.workspace = "coach";
    state.roles = ["coach"];
    const coachMarkup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(coachMarkup).toContain('data-relationships="Campus Leads"');
    expect(coachMarkup).toContain("Campus Lead relationships for your team will appear here.");
    expect(coachMarkup).toContain('data-counselors="0"');

    state.workspace = "counselor";
    state.roles = ["counselor"];
    const counselorMarkup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(counselorMarkup).toContain('data-relationships="Campus Leads"');
    expect(counselorMarkup).toContain('data-relationships="Assigned Coach"');
    expect(counselorMarkup).toContain("An assigned Coach Team will appear here.");
  });

  it("adds the first-login welcome without replacing workspace Sessions or relationship panels", async () => {
    state.workspace = "coach";
    state.roles = ["coach"];
    state.welcomeVisible = true;
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-welcome="true"');
    expect(markup).toContain('class="mx-auto w-full min-w-0 pb-0"');
    expect(markup).toContain('data-sessions="primary"');
    expect(markup).toContain('data-relationships="Campus Leads"');
    expect(markup).toContain('data-counselors="1"');
  });

  it("keeps Counselors in the Counseling Workspace without loading Couple data", async () => {
    state.workspace = "counselor";
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-sessions="primary"');
    expect(markup).toContain('data-coach-empty-state="false"');
    expect(markup).not.toContain('data-couple-workspace="true"');
    expect(markup).toContain('data-relationships="Campus Leads"');
    expect(markup).toContain('data-relationships="Assigned Coach"');
    expect(markup).toContain("Coach Team");
    expect(getCoupleWorkspaceData).not.toHaveBeenCalled();
  });

  it("redirects the Admin Workspace entry to the shared Dashboard", async () => {
    state.workspace = "admin";
    state.roles = ["admin"];
    await expect(WorkspaceRoute({})).rejects.toMatchObject({ digest: expect.stringContaining("/dashboard") });
    expect(getAdminDashboardCounts).not.toHaveBeenCalled();
  });

  it("redirects the Super Admin Workspace entry to the shared Dashboard", async () => {
    state.workspace = "admin";
    state.roles = ["super_admin"];
    await expect(WorkspaceRoute({})).rejects.toMatchObject({ digest: expect.stringContaining("/dashboard") });
    expect(getAdminDashboardCounts).not.toHaveBeenCalled();
  });

  it("does not request Admin dashboard data for non-Admin workspaces", async () => {
    state.workspace = "coach";
    state.roles = ["coach"];
    await WorkspaceRoute({});
    expect(getAdminDashboardCounts).not.toHaveBeenCalled();
  });

  it("renders the server-resolved Couple Workspace at the shared entry point", async () => {
    state.workspace = "couple";
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain('data-couple-workspace="true"');
    expect(markup).toContain("Alex &amp; Jordan");
    expect(markup).toContain('data-assessment-profile="profile"');
    expect(getCoupleWorkspaceData).toHaveBeenCalledWith("profile");
    expect(getOptionalCouplePrepareEnrichDocument).toHaveBeenCalledWith("profile");
  });

  it("keeps the Couple dashboard available when the optional document is unavailable", async () => {
    state.workspace = "couple";
    getOptionalCouplePrepareEnrichDocument.mockResolvedValueOnce({ document: null, unavailable: true });
    const markup = renderToStaticMarkup(await WorkspaceRoute({}));
    expect(markup).toContain("Document details are temporarily unavailable.");
    expect(markup).not.toContain("Prepare &amp; Enrich document is unavailable");
  });
});
