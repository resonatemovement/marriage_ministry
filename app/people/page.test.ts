import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  getPeopleRecords: vi.fn(),
  getCampusList: vi.fn(),
  getCampusLeadOversight: vi.fn(),
  getCampusLeadTeamDirectory: vi.fn(),
  cookies: vi.fn(),
}));

vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: () => null }));
vi.mock("@/features/people/people-page", () => ({ PeoplePage: () => null }));
vi.mock("@/features/people/queries", () => ({ getPeopleRecords: mocks.getPeopleRecords }));
vi.mock("@/features/settings/campus-queries", () => ({ getCampusList: mocks.getCampusList }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireWorkspace }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCampusDirectoryAssignments: async () => ({ names: new Map(), staff: new Map() }), campusOversightPeopleRecords: () => [], campusTeamPeopleRecords: () => [], getCurrentCampusLeadOversight: mocks.getCampusLeadOversight, getCurrentCampusLeadTeamDirectory: mocks.getCampusLeadTeamDirectory }));
vi.mock("@/features/dashboard/team-availability", () => ({ filterDashboardAvailabilityTeams: () => [] }));
vi.mock("@/features/dashboard/team-availability-queries", () => ({ getDashboardTeamAvailability: vi.fn() }));
vi.mock("@/features/people/invite-people-form", () => ({ InvitePeopleForm: () => null }));
vi.mock("@/features/people/breadcrumbs", () => ({ peopleListHref: () => "/people" }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));

import PeopleRoute from "./page";

const route = (params: Record<string, string> = {}) => PeopleRoute({ searchParams: Promise.resolve(params) as Promise<{ filter?: string; q?: string; caseStatus?: string; workflowStage?: string; workflowSession?: string; campusStage?: string; campusSession?: string; availability?: string; campusId?: string }> });

describe("People & Teams authorized campus filter", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"], workspaces: ["admin"], isImpersonating: false });
    mocks.getPeopleRecords.mockResolvedValue({ records: [] });
    mocks.getCampusList.mockResolvedValue([{ id: "fremont", name: "Fremont", active: true }, { id: "hayward", name: "Hayward", active: true }]);
    mocks.getCampusLeadOversight.mockResolvedValue({ rows: [], campusIds: ["hayward"] });
    mocks.getCampusLeadTeamDirectory.mockResolvedValue({ teams: [], campusIds: ["hayward"] });
    mocks.cookies.mockResolvedValue({ get: () => undefined });
  });

  it.each([
    { roles: ["admin"], workspaces: ["admin"] },
    { roles: ["super_admin"], workspaces: ["admin"] },
  ])("applies the requested campus server-side for Admin and Super Admin (%j)", async (identity) => {
    mocks.requireWorkspace.mockResolvedValue({ ...identity, isImpersonating: false });
    await route({ filter: "coaches", campusId: "hayward" });
    expect(mocks.getPeopleRecords).toHaveBeenCalledWith("coaches", "", null, undefined, "hayward");
  });

  it("passes only the Campus Lead's authorized campus list to the shared filter", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    const result = await route({ filter: "all" });
    expect(mocks.getPeopleRecords).not.toHaveBeenCalled();
    expect(mocks.getCampusLeadOversight).toHaveBeenCalledWith(null);
    expect(mocks.getCampusLeadTeamDirectory).toHaveBeenCalledOnce();
    expect(result.props.children.props.campuses).toEqual([{ id: "hayward", name: "Hayward" }]);
  });

  it("preserves all campuses when the Campus Lead is assigned multiple campuses", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.getCampusLeadOversight.mockResolvedValue({ rows: [], campusIds: ["hayward", "fremont"] });
    mocks.getCampusLeadTeamDirectory.mockResolvedValue({ teams: [], campusIds: ["hayward", "fremont"] });
    const result = await route({ filter: "all" });
    expect(result.props.children.props.campuses).toEqual([{ id: "fremont", name: "Fremont" }, { id: "hayward", name: "Hayward" }]);
  });

  it("honors the tile's explicit All Campuses selection over a saved campus cookie", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    mocks.cookies.mockResolvedValue({ get: () => ({ value: "fremont" }) });
    mocks.getCampusLeadOversight.mockResolvedValue({ rows: [], campusIds: ["hayward", "fremont"] });
    await route({ filter: "couples", campusId: "" });
    expect(mocks.getCampusLeadOversight).toHaveBeenCalledWith("");
  });

  it("rejects a Campus Lead campus outside their scope before loading records", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"], isImpersonating: false });
    const result = await route({ filter: "coaches", campusId: "fremont" });
    expect(mocks.getPeopleRecords).not.toHaveBeenCalled();
    expect(result.props.children.props.error).toBe("unauthorized");
    expect(result.props.children.props.records).toEqual([]);
  });
});
