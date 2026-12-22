import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  detail: vi.fn(),
  campusDetail: vi.fn(),
  campusTeamDetail: vi.fn(),
  progress: vi.fn(),
  session: vi.fn(),
  assessments: vi.fn(),
  notifications: vi.fn(),
  teamScope: vi.fn(),
  oversight: vi.fn(),
  coupleCampuses: vi.fn(),
  hierarchy: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireWorkspace }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: () => null }));
vi.mock("@/features/people/people-detail-page", () => ({ PeopleDetailPage: () => null }));
vi.mock("@/features/people/detail-queries", () => ({ getPeopleDetail: mocks.detail, getCampusLeadCoupleDetail: mocks.campusDetail, getCampusLeadTeamDetail: mocks.campusTeamDetail }));
vi.mock("@/features/people/detail-action-queries", () => ({ getPeopleDetailActionContext: vi.fn() }));
vi.mock("@/features/people/operational-hierarchy-queries", () => ({ getOperationalHierarchy: mocks.hierarchy }));
vi.mock("@/features/onboarding/admin-readiness", () => ({ getAdminOnboardingReadiness: vi.fn() }));
vi.mock("@/features/prepare-enrich/server", () => ({ getAdminPrepareEnrichDocuments: vi.fn() }));
vi.mock("@/features/counseling-sessions/oversight-queries", () => ({ getCounselingOversightProgress: mocks.progress }));
vi.mock("@/features/counseling-sessions/oversight-rail-queries", () => ({ getOversightCounselorNodes: vi.fn(async () => []) }));
vi.mock("@/features/counseling-sessions/queries", () => ({ getCounselingSessionCard: mocks.session }));
vi.mock("@/features/assessments/counselor-management-queries", () => ({ getCounselorAssessmentManagement: mocks.assessments }));
vi.mock("@/features/notifications/meeting-notifications", () => ({ getMeetingNotificationRows: mocks.notifications }));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentCampusLeadTeamScope: mocks.teamScope }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCurrentCampusLeadOversight: mocks.oversight }));
vi.mock("@/features/people/couple-campuses", () => ({ getAuthorizedCoupleCampuses: mocks.coupleCampuses, coupleCampusLabel: (campuses: { name: string }[]) => campuses.map((campus) => campus.name).join(" · ") }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not found"); }) }));

import PeopleDetailRoute from "./page";

const direct = { teamId: "team-1", caseId: "direct-case" };
const subordinate = { teamId: "child-team", caseId: "subordinate-case" };
const route = (recordId = "team-1") => PeopleDetailRoute({ params: Promise.resolve({ recordId }), searchParams: Promise.resolve({}) });

describe("People team profile inline case reads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"], workspaces: ["admin"], isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "counselors", members: [] });
    mocks.campusDetail.mockResolvedValue(null);
    mocks.campusTeamDetail.mockImplementation(async (_id, detail) => detail);
    mocks.progress.mockResolvedValue([direct, subordinate]);
    mocks.session.mockResolvedValue({ team: { counselor: { id: "team-1" } }, partners: [], state: { meeting: { id: "meeting-1" } } });
    mocks.assessments.mockResolvedValue({ assessments: [] });
    mocks.notifications.mockResolvedValue([]);
    mocks.teamScope.mockResolvedValue({ ownTeamIds: ["team-1"], coachTeamIds: [], counselorTeamIds: [] });
    mocks.oversight.mockResolvedValue({ rows: [] });
    mocks.coupleCampuses.mockResolvedValue(new Map([["couple-1", [{ campusId: "campus-1", name: "Fremont" }]]]));
    mocks.hierarchy.mockImplementation(async (campusIds: string[]) => ({ campuses: campusIds.map((id) => ({ id, name: id === "hayward" ? "Hayward" : "Fremont", campusLeads: [], coaches: [] })) }));
  });

  it.each([
    { roles: ["admin"], workspaces: ["admin"] },
    { roles: ["super_admin", "admin"], workspaces: ["admin"] },
  ])("preserves Admin hierarchy access and scopes the loader to the viewed team campus (%j)", async (access) => {
    mocks.requireWorkspace.mockResolvedValue({ ...access, isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "campus_leads", campusId: "hayward", campusIds: ["hayward"], members: [] });
    const result = await route();
    expect(mocks.hierarchy).toHaveBeenCalledExactlyOnceWith(["hayward"]);
    expect(result.props.children[1].props.hierarchy).toEqual({ campuses: [{ id: "hayward", name: "Hayward", campusLeads: [], coaches: [] }] });
  });

  it("preserves multi-campus scope from the viewed team", async () => {
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "coaches", campusId: "hayward", campusIds: ["hayward", "fremont"], members: [] });
    await route();
    expect(mocks.hierarchy).toHaveBeenCalledExactlyOnceWith(["hayward", "fremont"]);
  });

  it("keeps hierarchy access unavailable to Campus Lead viewers", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "campus_leads", campusId: "hayward", members: [] });
    await route();
    expect(mocks.hierarchy).not.toHaveBeenCalled();
  });

  it.each(["counselors", "coaches", "campus_leads"])("loads authorized summaries for direct %s cases only", async (type) => {
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type, members: [] });
    await route();
    expect(mocks.progress).toHaveBeenCalledExactlyOnceWith("team-1");
    expect(mocks.session).toHaveBeenCalledExactlyOnceWith("direct-case", "admin");
    expect(mocks.assessments).toHaveBeenCalledExactlyOnceWith("direct-case", [], true, null);
    expect(mocks.notifications).toHaveBeenCalledExactlyOnceWith("direct-case", "meeting-1");
  });

  it.each([null, { team: { counselor: { id: "other-team" } } }])("withholds richer reads when the scoped case is unavailable or has changed owners", async (card) => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.session.mockResolvedValue(card);
    await route();
    expect(mocks.session).toHaveBeenCalledExactlyOnceWith("direct-case", "campus_lead");
    expect(mocks.assessments).not.toHaveBeenCalled();
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it("does not load rich team case details under an impersonated identity", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: true });
    await route();
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.assessments).not.toHaveBeenCalled();
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it("denies an unrelated team before loading protected detail under Campus Lead impersonation", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: true });
    mocks.teamScope.mockResolvedValue({ ownTeamIds: ["own-team"], coachTeamIds: [], counselorTeamIds: [] });
    await expect(route()).rejects.toThrow("not found");
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("enriches authorized Campus Lead Coach/Counselor details but never uses that path for Admin or View As", async () => {
    for (const type of ["coaches", "counselors"] as const) {
      mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
      mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type, campusId: "campus-1", members: [] });
      await route();
      expect(mocks.campusTeamDetail).toHaveBeenCalledWith("team-1", expect.objectContaining({ type }));
      mocks.campusTeamDetail.mockClear();
    }
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: true });
    await route();
    expect(mocks.campusTeamDetail).not.toHaveBeenCalled();
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin", "campus_lead"], workspaces: ["admin", "campus_lead"], isImpersonating: false });
    await route();
    expect(mocks.campusTeamDetail).not.toHaveBeenCalled();
  });

  it.each([false, true])("loads a same-campus Couple for Campus Lead, impersonating=%s", async (isImpersonating) => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating });
    mocks.oversight.mockResolvedValue({ rows: [{ couple_group_id: "couple-1" }] });
    mocks.detail.mockResolvedValue({ kind: "group", id: "couple-1", type: "couples", campusId: "campus-1", members: [], counselingStatus: null });
    const result = await route("couple-1");
    expect(result).toBeDefined();
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith("couple-1");
    const [realtime] = result.props.children;
    if (isImpersonating) expect(realtime).toBeNull();
    else expect(realtime.props.campusIds).toEqual(["campus-1"]);
  });

  it("subscribes a split-campus Couple detail to both affiliated campuses", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.oversight.mockResolvedValue({ rows: [{ couple_group_id: "couple-1" }] });
    mocks.detail.mockResolvedValue({ kind: "group", id: "couple-1", type: "couples", campusId: "campus-1", members: [], counselingStatus: null });
    mocks.coupleCampuses.mockResolvedValue(new Map([["couple-1", [{ campusId: "campus-1", name: "Fremont" }, { campusId: "campus-2", name: "Hayward" }]]]));
    const result = await route("couple-1");
    const [realtime] = result.props.children;
    expect(realtime.props.campusIds).toEqual(["campus-1", "campus-2"]);
  });

  it("denies a cross-campus Couple absent from the authorized projection", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: true });
    await expect(route("couple-other-campus")).rejects.toThrow("not found");
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it.each([null, "case-1"])("preserves shared detail loading for authorized Couple case state %s", async (caseId) => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.oversight.mockResolvedValue({ rows: [{ couple_group_id: "couple-1", counseling_case_id: caseId }] });
    mocks.detail.mockResolvedValue({ kind: "group", id: "couple-1", type: "couples", members: [], counselingStatus: caseId ? "active" : null });
    await expect(route("couple-1")).resolves.toBeDefined();
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.assessments).not.toHaveBeenCalled();
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it.each([null, "case-1"])("uses authorized oversight identity when RLS hides a Couple with case %s", async (caseId) => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.oversight.mockResolvedValue({ rows: [{ couple_group_id: "couple-1", couple_name: "Anthony Stevens & Jennifer McIntosh", campus_id: "campus-1", counseling_case_id: caseId, case_status: caseId ? "active" : null, assigned_teams: [] }] });
    mocks.detail.mockResolvedValue(null);
    mocks.campusDetail.mockResolvedValue({ detail: { kind: "group", id: "couple-1", name: "Anthony Stevens & Jennifer McIntosh", type: "couples", members: [], counselingStatus: caseId ? "active" : null }, progress: { session: null, homework: null, assessments: null } });
    const result = await route("couple-1");
    const page = result.props.children[1];
    expect(page.props.detail).toMatchObject({ id: "couple-1", name: "Anthony Stevens & Jennifer McIntosh", type: "couples", counselingStatus: caseId ? "active" : null });
    expect(page.props.campusProgress).toEqual({ session: null, homework: null, assessments: null });
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.assessments).not.toHaveBeenCalled();
  });

  it("keeps direct Campus Lead summaries available when the assessment catalog denies access", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "campus_leads", members: [] });
    mocks.assessments.mockRejectedValue(new Error("Not authorized"));
    await expect(route()).resolves.toBeDefined();
    expect(mocks.session).toHaveBeenCalledExactlyOnceWith("direct-case", "campus_lead");
    expect(mocks.notifications).toHaveBeenCalledExactlyOnceWith("direct-case", "meeting-1");
  });
});
