import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ownTeamIds: vi.fn(async (workspace: "coach" | "counselor") => [`${workspace}-own`]),
  relationships: vi.fn(async (workspace: "coach" | "counselor") => workspace === "coach"
    ? [{ id: "lead", relationshipType: "campus_lead" }, { id: "counselor", relationshipType: "counselor" }]
    : [{ id: "lead", relationshipType: "campus_lead" }, { id: "coach", relationshipType: "coach" }]),
  details: vi.fn(async (_workspace: "coach" | "counselor", id: string) => ({
    kind: "group" as const, id, type: id === "lead" ? "campus_leads" as const : id === "counselor" ? "counselors" as const : "coaches" as const,
    name: `${id} team`, campusId: "campus-a", campus: "Hayward", updatedAt: "", members: [{ pending: false, photoUrl: `photo:${id}` }],
    counselingStatus: null, activeAssignmentCount: 0, assignmentSummary: "", coachAssignment: null, counselorAssignment: null,
    campusLeadAssignment: null, supervisionSummary: "", operationalStatuses: [], assignedCouples: [],
  })),
  progress: vi.fn(async (teamId: string) => [{ teamId, caseId: `${teamId}-case` }]),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({
  getCurrentWorkspaceRealtimeTeamIds: mocks.ownTeamIds,
  getCurrentWorkspaceTeamRelationships: mocks.relationships,
  getCurrentWorkspaceRelationshipDetail: mocks.details,
}));
vi.mock("@/features/counseling-sessions/oversight-queries", () => ({ getCounselingOversightProgress: mocks.progress }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: async (path: string | null) => path ? `photo:${path}` : null }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: () => {
      const query: Record<string, unknown> = {};
      let ids: string[] = [];
      query.select = () => query;
      query.in = (_column: string, values: string[]) => { ids = values; return query; };
      query.eq = () => query;
      query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [{
        id: ids[0] ?? "own-team", name: "stale name", group_type: ids[0] === "counselor-own" ? "counselor_team" : "coach_team", campus_id: "campus-a", campus: { name: "Hayward" },
        group_members: [{ ended_at: null, member_position: 1, profile: { id: "member", first_name: "Adam", last_name: "West", photo_path: "adam.avif" } }], invitations: [],
      }], error: null }).then(resolve);
      return query;
    },
  }),
}));

import { getCurrentWorkspaceOperationalHierarchy } from "./operational-hierarchy-queries";

describe("staff workspace operational hierarchy projection", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("limits Coach hierarchy to the own team, authorized Campus Leads, and supervised Counselors", async () => {
    mocks.ownTeamIds.mockResolvedValueOnce(["own-team"]);
    const hierarchy = await getCurrentWorkspaceOperationalHierarchy("coach");
    expect(hierarchy.campuses).toHaveLength(1);
    expect(hierarchy.campuses[0]?.campusLeads.map(({ id }) => id)).toEqual(["lead"]);
    expect(hierarchy.campuses[0]?.coaches).toMatchObject([{ id: "own-team", href: "/workspace", counselors: [{ id: "counselor", href: "/workspace/counselors/counselor" }] }]);
    expect(hierarchy.campuses[0]?.coaches[0]?.counselors[0]?.progress).toEqual([{ teamId: "counselor", caseId: "counselor-case" }]);
    expect(mocks.progress.mock.calls.map(([teamId]) => teamId).sort()).toEqual(["counselor", "own-team"]);
  });

  it("limits Counselor hierarchy to the own team, authorized Campus Leads, and assigned Coach", async () => {
    mocks.ownTeamIds.mockResolvedValueOnce(["counselor-own"]);
    mocks.details.mockImplementation(async (_workspace, id) => ({
      kind: "group", id, type: id === "lead" ? "campus_leads" : "coaches", name: `${id} team`, campusId: "campus-a", campus: "Hayward", updatedAt: "", members: [],
      counselingStatus: null, activeAssignmentCount: 0, assignmentSummary: "", coachAssignment: null, counselorAssignment: null,
      campusLeadAssignment: null, supervisionSummary: "", operationalStatuses: [], assignedCouples: [],
    }));
    const hierarchy = await getCurrentWorkspaceOperationalHierarchy("counselor");
    expect(hierarchy.campuses[0]?.campusLeads.map(({ id }) => id)).toEqual(["lead"]);
    expect(hierarchy.campuses[0]?.coaches).toMatchObject([{ id: "coach", href: "/workspace/relationships/coach", counselors: [{ id: "counselor-own", href: "/workspace" }] }]);
    expect(mocks.progress.mock.calls.map(([teamId]) => teamId)).toEqual(["counselor-own"]);
  });

  it("returns no hierarchy when the authorized current-team loader returns no team IDs", async () => {
    mocks.ownTeamIds.mockResolvedValueOnce([]);
    await expect(getCurrentWorkspaceOperationalHierarchy("coach")).resolves.toEqual({ campuses: [] });
    expect(mocks.relationships).not.toHaveBeenCalled();
  });
});
