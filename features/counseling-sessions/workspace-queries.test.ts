import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  relationshipRpc: vi.fn(),
  filters: [] as { table: string; method: string; args: unknown[] }[],
  coachTeams: [{ id: "coach-team", group_type: "coach_team" }],
  campusLeadTeams: [{ id: "lead-team" }],
  campusLeadAssignments: [{ campus_id: "campus-a", campuses: { active: true } }],
  counselorTeams: [{ id: "counselor-team-a", group_type: "counselor_team" }],
  counselorAssignments: [
    { counselor_group: { id: "counselor-b", name: "Zed & Amy", group_type: "counselor_team", active: true, campus: { name: "Fremont" }, group_members: [{ ended_at: null, member_position: 1, profile: { first_name: "Zed", last_name: "Zeller", email: "zed@example.test" } }, { ended_at: null, member_position: 2, profile: { first_name: "Amy", last_name: "Adams", email: "amy@example.test" } }] } },
    { counselor_group: { id: "counselor-a", name: "John & Stacy Wu", group_type: "counselor_team", active: true, campus: { name: "Oakland" }, group_members: [{ ended_at: null, member_position: 1, profile: { first_name: "John", last_name: "Wu", email: "john@example.test" } }, { ended_at: null, member_position: 2, profile: { first_name: "Stacy", last_name: "Wu", email: "stacy@example.test" } }] } },
    { counselor_group: { id: "coach-other", name: "Other Coaches", group_type: "coach_team", active: true, campus: null } },
    { counselor_group: { id: "inactive-counselor", name: "Inactive", group_type: "counselor_team", active: false, campus: null } },
  ] as { counselor_group_id?: string; counselor_group: { id: string; name?: string; group_type: string; active: boolean; campus?: { name: string } | null; group_members?: { ended_at: string | null; member_position?: number | null; profile: { first_name: string; last_name: string; email: string } | null }[] } }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.identity }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    rpc: mocks.relationshipRpc,
    auth: { getClaims: async () => ({ data: { claims: { sub: "coach-member" } }, error: null }) },
    from: (table: string) => {
      const query: Record<string, unknown> = {};
      query.select = (columns: string) => { mocks.filters.push({ table, method: "select", args: [columns] }); return query; };
      let groupType = "";
      for (const method of ["select", "eq", "is", "in"]) {
        if (method === "select") continue;
        query[method] = (...args: unknown[]) => {
          mocks.filters.push({ table, method, args });
          if (table === "groups" && method === "eq" && args[0] === "group_type") groupType = String(args[1]);
          return query;
        };
      }
      const result = () => {
        if (table === "groups") return groupType === "counselor_team" ? mocks.counselorTeams : groupType === "campus_lead_team" ? mocks.campusLeadTeams : groupType === "coach_team" ? mocks.coachTeams : [...mocks.coachTeams, ...mocks.counselorTeams];
        if (table === "supervision_assignments") return mocks.counselorAssignments;
        if (table === "campus_lead_assignments") return mocks.campusLeadAssignments;
        if (table === "case_assignments") {
          const groupIds = mocks.filters.filter(({ table: sourceTable, method }) => sourceTable === "case_assignments" && method === "in").at(-1)?.args[1] as string[] | undefined;
          if (groupIds?.includes("counselor-team-a")) return [
            { counseling_case_id: "case-a", assigned_group_id: "counselor-team-a", assignment_type: "counselor", ended_at: null },
            { counseling_case_id: "case-ended", assigned_group_id: "counselor-team-a", assignment_type: "counselor", ended_at: "ended" },
          ];
          if (groupIds?.includes("lead-team")) return [
            { counseling_case_id: "lead-direct", assigned_group_id: "lead-team", assignment_type: "counselor", ended_at: null },
            { counseling_case_id: "lead-campus-ownership", assigned_group_id: null, assignment_type: "campus_lead", ended_at: null },
          ];
          if (groupIds?.some((id) => ["counselor-a", "counselor-b"].includes(id))) return [
            { counseling_case_id: "annie-john", assigned_group_id: "coach-team", assignment_type: "counselor", ended_at: null },
            { counseling_case_id: "supervised-case", assigned_group_id: "counselor-a", assignment_type: "counselor", ended_at: null },
            { counseling_case_id: "case-ended", assigned_group_id: "counselor-a", assignment_type: "counselor", ended_at: "ended" },
          ];
          return [
          { counseling_case_id: "john-stacy", assigned_group_id: "coach-team", assignment_type: "coach", ended_at: null },
            { counseling_case_id: "annie-john", assigned_group_id: "coach-team", assignment_type: "counselor", ended_at: null },
            { counseling_case_id: "supervised-case", assigned_group_id: "counselor-a", assignment_type: "counselor", ended_at: null },
          ];
        }
        return [
          { counseling_case_id: "john-stacy", assigned_group_id: "coach-team", assignment_type: "coach", ended_at: null },
          { counseling_case_id: "annie-john", assigned_group_id: "coach-team", assignment_type: "counselor", ended_at: null },
        ];
      };
      query.maybeSingle = () => Promise.resolve({ data: result(), error: null });
      query.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
        return Promise.resolve({ data: result(), error: null }).then(resolve, reject);
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: async (path: string | null) => path ? `signed:${path}` : null }));

import { getCounselorCaseScope, getCurrentCampusLeadCaseScope, getCurrentCampusLeadTeamScope, getCurrentCoachCaseScope, getCurrentCoachCounselors, getCurrentWorkspaceRealtimeTeamIds, getCurrentWorkspaceRelationshipDetail, getCurrentWorkspaceTeamRelationships } from "./workspace-queries";

describe("current Coach counseling scope query", () => {
  beforeEach(() => {
    mocks.filters.length = 0;
    mocks.relationshipRpc.mockReset().mockResolvedValue({ data: [
      { relationship_type: "campus_lead", team_id: "lead", group_type: "campus_lead_team", team_name: null, campus_name: "Oakland", group_members: [{ ended_at: null, member_position: 1, profile: { first_name: "Mary", last_name: "Lead" } }, { ended_at: null, member_position: 2, profile: { first_name: "John", last_name: "Lead" } }], invitations: [] },
      { relationship_type: "coach", team_id: "coach", group_type: "coach_team", team_name: null, campus_name: "Oakland", group_members: [], invitations: [{ id: "invite-adam", status: "pending", member_position: 1, first_name: "Adam", last_name: "West", email: "adam@example.test" }, { id: "invite-lynda", status: "pending", member_position: 2, first_name: "Lynda", last_name: "Carter", email: "lynda@example.test" }] },
    ], error: null });
    mocks.identity.mockReset().mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "active", roles: ["coach"] } });
    mocks.counselorAssignments = [
    { counselor_group: { id: "counselor-b", name: "Zed & Amy", group_type: "counselor_team", active: true, campus: { name: "Fremont" }, group_members: [{ ended_at: null, member_position: 1, profile: { first_name: "Zed", last_name: "Zeller", email: "zed@example.test" } }, { ended_at: null, member_position: 2, profile: { first_name: "Amy", last_name: "Adams", email: "amy@example.test" } }] } },
    { counselor_group: { id: "counselor-a", name: "John & Stacy Wu", group_type: "counselor_team", active: true, campus: { name: "Oakland" }, group_members: [{ ended_at: null, member_position: 1, profile: { first_name: "John", last_name: "Wu", email: "john@example.test" } }, { ended_at: null, member_position: 2, profile: { first_name: "Stacy", last_name: "Wu", email: "stacy@example.test" } }] } },
      { counselor_group: { id: "coach-other", name: "Other Coaches", group_type: "coach_team", active: true, campus: null } },
      { counselor_group: { id: "inactive-counselor", name: "Inactive", group_type: "counselor_team", active: false, campus: null } },
    ];
  });

  it("queries active Counselor-of-record assignments without requiring an organizational Counselor role", async () => {
    await expect(getCurrentCoachCaseScope()).resolves.toEqual({
      caseIds: ["annie-john"],
      coupleContactCaseIds: ["annie-john"],
    });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "eq", args: ["assignment_type", "counselor"] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "in", args: ["assigned_group_id", ["coach-team"]] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "is", args: ["ended_at", null] });
  });

  it("keeps supervised Counselor Cases out of the Coach's direct scope", async () => {
    const scope = await getCurrentCoachCaseScope();
    expect(scope.caseIds).not.toContain("supervised-case");
    expect(scope.coupleContactCaseIds).not.toContain("supervised-case");
  });

  it("lists only active Counselor teams supervised by the signed-in active Coach team", async () => {
    await expect(getCurrentCoachCounselors()).resolves.toEqual([
      expect.objectContaining({ id: "counselor-a", name: "John & Stacy Wu", campus: "Oakland" }),
      expect.objectContaining({ id: "counselor-b", name: "Zed Zeller & Amy Adams", campus: "Fremont" }),
    ]);
    expect(mocks.filters).toContainEqual({ table: "supervision_assignments", method: "in", args: ["coach_group_id", ["coach-team"]] });
    expect(mocks.filters).toContainEqual({ table: "supervision_assignments", method: "is", args: ["ended_at", null] });
    expect(mocks.filters.some(({ table }) => table === "case_assignments")).toBe(false);
    expect(mocks.filters.find(({ table, method }) => table === "supervision_assignments" && method === "select")?.args[0]).toBe("counselor_group:groups!supervision_assignments_counselor_group_id_fkey(id,name,group_type,active,campus:campuses(name),group_members(ended_at,member_position,profile:profiles(first_name,last_name)),invitations(id,member_position,first_name,last_name,email,status))");
  });

  it.each([
    ["coach", "coach_team", "coach-team"],
    ["counselor", "counselor_team", "counselor-team-a"],
  ] as const)("resolves only the authenticated active %s team IDs for scoped Realtime subscriptions", async (workspace, groupType, expectedId) => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "workspace-member", accountStage: "active", roles: [workspace] } });
    await expect(getCurrentWorkspaceRealtimeTeamIds(workspace)).resolves.toEqual([expectedId]);
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_type", groupType] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_members.profile_id", "workspace-member"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "is", args: ["group_members.ended_at", null] });
  });

  it("does not resolve a Realtime topic for impersonation or an unauthorized workspace", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "admin-member", accountStage: "active", roles: ["admin"], isImpersonating: true } });
    await expect(getCurrentWorkspaceRealtimeTeamIds("coach")).resolves.toEqual([]);
    expect(mocks.filters).toHaveLength(0);
  });

  it("loads compact authorized Campus Lead and assigned Coach links through the existing relationship RPC", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "counselor-member", accountStage: "active", roles: ["counselor"] } });
    const relationships = await getCurrentWorkspaceTeamRelationships("counselor");
    expect(relationships).toEqual([
      { id: "lead", name: "Mary & John Lead", campus: "Oakland", relationshipType: "campus_lead", href: "/workspace/relationships/lead" },
      { id: "coach", name: "Adam West & Lynda Carter", campus: "Oakland", relationshipType: "coach", href: "/workspace/relationships/coach" },
    ]);
    expect(mocks.relationshipRpc).toHaveBeenCalledWith("get_current_workspace_team_relationships", { target_workspace: "counselor" });
  });

  it("does not query relationship data during impersonation or for an inactive identity", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "active", roles: ["coach"], isImpersonating: true } });
    await expect(getCurrentWorkspaceTeamRelationships("coach")).resolves.toEqual([]);
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "onboarding", roles: ["coach"] } });
    await expect(getCurrentWorkspaceTeamRelationships("coach")).resolves.toEqual([]);
    expect(mocks.relationshipRpc).not.toHaveBeenCalled();
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "lead-member", accountStage: "active", roles: ["campus_lead"] } });
    await getCurrentWorkspaceTeamRelationships("campus_lead");
    expect(mocks.relationshipRpc).not.toHaveBeenCalled();
  });

  it("fails closed without interrupting the existing workspace when relationship reads are unavailable", async () => {
    mocks.relationshipRpc.mockResolvedValueOnce({ data: null, error: { message: "function unavailable" } });
    await expect(getCurrentWorkspaceTeamRelationships("coach")).resolves.toEqual([]);
  });

  it("loads the existing full member-card projection only for a requested authorized relationship", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "active", roles: ["coach"] } });
    mocks.relationshipRpc.mockResolvedValueOnce({ data: [{ relationship_type: "campus_lead", team_id: "lead", group_type: "campus_lead_team", team_name: "Stored Lead Name", campus_id: "campus-a", campus_name: "Oakland", updated_at: "2026-12-01T00:00:00Z", members: [
      { id: "lead-one", member_position: 1, first_name: "Mary", last_name: "Lead", gender: null, email: "mary@example.test", phone: "5105550101", photo_path: "mary.avif", campus_id: "campus-a", status: "active", onboarding_completed_at: "2026-11-01T00:00:00Z" },
    ], invitations: [{ id: "lead-invite", member_position: 2, first_name: "John", last_name: "Lead", gender: null, email: "john@example.test", phone: "5105550102", status: "pending" }] }], error: null });

    const detail = await getCurrentWorkspaceRelationshipDetail("coach", "lead");
    expect(detail).toMatchObject({ id: "lead", type: "campus_leads", name: "Mary & John Lead", campus: "Oakland", updatedAt: "2026-12-01T00:00:00Z", members: [
      { id: "lead-one", name: "Mary Lead", email: "mary@example.test", phone: "5105550101", photoUrl: "signed:mary.avif", accountStatus: "Active", onboardingComplete: true },
      { id: "lead-invite", name: "John Lead", email: "john@example.test", pending: true, member_position: 2 },
    ] });
    expect(mocks.relationshipRpc).toHaveBeenCalledWith("get_current_workspace_team_relationship_profile", { target_workspace: "coach", target_team_id: "lead" });
  });

  it("does not request relationship profile details for View As or wrong-role identities", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "active", roles: ["coach"], isImpersonating: true } });
    await expect(getCurrentWorkspaceRelationshipDetail("coach", "lead")).resolves.toBeNull();
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "couple-member", accountStage: "active", roles: ["couple"] } });
    await expect(getCurrentWorkspaceRelationshipDetail("counselor", "coach")).resolves.toBeNull();
    expect(mocks.relationshipRpc).not.toHaveBeenCalled();
  });

  it("returns an empty Counselor panel when the active Coach team has no active supervisees", async () => {
    mocks.counselorAssignments = [];
    await expect(getCurrentCoachCounselors()).resolves.toEqual([]);
  });

  it("limits selected Counselor scope to active team membership and active Counselor assignments", async () => {
    await expect(getCounselorCaseScope("counselor-a")).resolves.toEqual({ caseIds: ["case-a"], coupleContactCaseIds: ["case-a"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_members.profile_id", "counselor-a"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["active", true] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "eq", args: ["assignment_type", "counselor"] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "is", args: ["ended_at", null] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "in", args: ["assigned_group_id", ["counselor-team-a"]] });
  });

  it("limits Campus Lead Sessions to direct Counselor-of-record Cases on its own team", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "lead-member", accountStage: "active", roles: ["campus_lead"] } });
    await expect(getCurrentCampusLeadCaseScope()).resolves.toEqual({ caseIds: ["lead-direct"], coupleContactCaseIds: ["lead-direct"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_type", "campus_lead_team"] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "in", args: ["assigned_group_id", ["lead-team"]] });
    expect(mocks.filters).toContainEqual({ table: "case_assignments", method: "eq", args: ["assignment_type", "counselor"] });
  });

  it("derives supervisory team scope from active campus affiliation without staff assignment edges", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "selected-lead", accountStage: "active", roles: ["campus_lead"] } });
    mocks.campusLeadAssignments = [{ campus_id: "campus-a", campuses: { active: true } }];
    expect(await getCurrentCampusLeadTeamScope()).toEqual({ ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: ["counselor-team-a"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_members.profile_id", "selected-lead"] });
    expect(mocks.filters).toContainEqual({ table: "campus_lead_assignments", method: "eq", args: ["profile_id", "selected-lead"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "in", args: ["campus_id", ["campus-a"]] });
    expect(mocks.filters.every(({ table }) => table !== "campus_lead_coach_assignments")).toBe(true);
    expect(mocks.filters.every(({ table }) => table !== "supervision_assignments")).toBe(true);
  });

});
