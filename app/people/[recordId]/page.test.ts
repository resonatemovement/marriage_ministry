import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  detail: vi.fn(),
  progress: vi.fn(),
  session: vi.fn(),
  assessments: vi.fn(),
  notifications: vi.fn(),
  teamScope: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireWorkspace }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: () => null }));
vi.mock("@/features/people/people-detail-page", () => ({ PeopleDetailPage: () => null }));
vi.mock("@/features/people/detail-queries", () => ({ getPeopleDetail: mocks.detail }));
vi.mock("@/features/people/detail-action-queries", () => ({ getPeopleDetailActionContext: vi.fn() }));
vi.mock("@/features/people/operational-hierarchy-queries", () => ({ getOperationalHierarchy: vi.fn() }));
vi.mock("@/features/onboarding/admin-readiness", () => ({ getAdminOnboardingReadiness: vi.fn() }));
vi.mock("@/features/prepare-enrich/server", () => ({ getAdminPrepareEnrichDocuments: vi.fn() }));
vi.mock("@/features/counseling-sessions/oversight-queries", () => ({ getCounselingOversightProgress: mocks.progress }));
vi.mock("@/features/counseling-sessions/oversight-rail-queries", () => ({ getOversightCounselorNodes: vi.fn(async () => []) }));
vi.mock("@/features/counseling-sessions/queries", () => ({ getCounselingSessionCard: mocks.session }));
vi.mock("@/features/assessments/counselor-management-queries", () => ({ getCounselorAssessmentManagement: mocks.assessments }));
vi.mock("@/features/notifications/meeting-notifications", () => ({ getMeetingNotificationRows: mocks.notifications }));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentCampusLeadTeamScope: mocks.teamScope }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not found"); }) }));

import PeopleDetailRoute from "./page";

const direct = { teamId: "team-1", caseId: "direct-case" };
const subordinate = { teamId: "child-team", caseId: "subordinate-case" };
const route = () => PeopleDetailRoute({ params: Promise.resolve({ recordId: "team-1" }), searchParams: Promise.resolve({}) });

describe("People team profile inline case reads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"], workspaces: ["admin"], isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "counselors", members: [] });
    mocks.progress.mockResolvedValue([direct, subordinate]);
    mocks.session.mockResolvedValue({ team: { counselor: { id: "team-1" } }, partners: [], state: { meeting: { id: "meeting-1" } } });
    mocks.assessments.mockResolvedValue({ assessments: [] });
    mocks.notifications.mockResolvedValue([]);
    mocks.teamScope.mockResolvedValue({ ownTeamIds: ["team-1"], coachTeamIds: [], counselorTeamIds: [] });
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

  it("keeps direct Campus Lead summaries available when the assessment catalog denies access", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.detail.mockResolvedValue({ kind: "group", id: "team-1", type: "campus_leads", members: [] });
    mocks.assessments.mockRejectedValue(new Error("Not authorized"));
    await expect(route()).resolves.toBeDefined();
    expect(mocks.session).toHaveBeenCalledExactlyOnceWith("direct-case", "campus_lead");
    expect(mocks.notifications).toHaveBeenCalledExactlyOnceWith("direct-case", "meeting-1");
  });
});
