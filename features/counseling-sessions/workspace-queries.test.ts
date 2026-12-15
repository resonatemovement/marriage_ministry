import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  filters: [] as { table: string; method: string; args: unknown[] }[],
  coachTeams: [{ id: "coach-team" }],
  campusLeadTeams: [{ id: "lead-team" }],
  campusLeadCoachAssignments: [{ coach_group_id: "coach-team", coach_group: { id: "coach-team", active: true, group_type: "coach_team", name: "Coach Team", campus: null, group_members: [{ ended_at: null, profile: { first_name: "Coach", last_name: "One", email: "coach@example.test" } }, { ended_at: null, profile: { first_name: "Coach", last_name: "Two", email: "coach2@example.test" } }] } }],
  counselorTeams: [{ id: "counselor-team-a" }],
  counselorAssignments: [
    { counselor_group: { id: "counselor-b", name: "Zed & Amy", group_type: "counselor_team", active: true, campus: { name: "Fremont" }, group_members: [{ ended_at: null, profile: { first_name: "Zed", last_name: "Zeller", email: "zed@example.test" } }, { ended_at: null, profile: { first_name: "Amy", last_name: "Adams", email: "amy@example.test" } }] } },
    { counselor_group: { id: "counselor-a", name: "John & Stacy Wu", group_type: "counselor_team", active: true, campus: { name: "Oakland" }, group_members: [{ ended_at: null, profile: { first_name: "John", last_name: "Wu", email: "john@example.test" } }, { ended_at: null, profile: { first_name: "Stacy", last_name: "Wu", email: "stacy@example.test" } }] } },
    { counselor_group: { id: "coach-other", name: "Other Coaches", group_type: "coach_team", active: true, campus: null } },
    { counselor_group: { id: "inactive-counselor", name: "Inactive", group_type: "counselor_team", active: false, campus: null } },
  ] as { counselor_group_id?: string; counselor_group: { id: string; name?: string; group_type: string; active: boolean; campus?: { name: string } | null; group_members?: { ended_at: string | null; profile: { first_name: string; last_name: string; email: string } | null }[] } }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.identity }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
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
        if (table === "groups") return groupType === "counselor_team" ? mocks.counselorTeams : groupType === "campus_lead_team" ? mocks.campusLeadTeams : mocks.coachTeams;
        if (table === "supervision_assignments") return mocks.counselorAssignments;
        if (table === "campus_lead_coach_assignments") return mocks.campusLeadCoachAssignments;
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

import { getCounselorCaseScope, getCurrentCampusLeadCaseScope, getCurrentCampusLeadCoaches, getCurrentCampusLeadTeamScope, getCurrentCoachCaseScope, getCurrentCoachCounselors } from "./workspace-queries";

describe("current Coach counseling scope query", () => {
  beforeEach(() => {
    mocks.filters.length = 0;
    mocks.identity.mockReset().mockResolvedValue({ effectiveIdentity: { id: "coach-member", accountStage: "active", roles: ["coach"] } });
    mocks.counselorAssignments = [
    { counselor_group: { id: "counselor-b", name: "Zed & Amy", group_type: "counselor_team", active: true, campus: { name: "Fremont" }, group_members: [{ ended_at: null, profile: { first_name: "Zed", last_name: "Zeller", email: "zed@example.test" } }, { ended_at: null, profile: { first_name: "Amy", last_name: "Adams", email: "amy@example.test" } }] } },
    { counselor_group: { id: "counselor-a", name: "John & Stacy Wu", group_type: "counselor_team", active: true, campus: { name: "Oakland" }, group_members: [{ ended_at: null, profile: { first_name: "John", last_name: "Wu", email: "john@example.test" } }, { ended_at: null, profile: { first_name: "Stacy", last_name: "Wu", email: "stacy@example.test" } }] } },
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
      { id: "counselor-a", name: "John Wu & Stacy Wu", campus: "Oakland" },
      { id: "counselor-b", name: "Zed Zeller & Amy Adams", campus: "Fremont" },
    ]);
    expect(mocks.filters).toContainEqual({ table: "supervision_assignments", method: "in", args: ["coach_group_id", ["coach-team"]] });
    expect(mocks.filters).toContainEqual({ table: "supervision_assignments", method: "is", args: ["ended_at", null] });
    expect(mocks.filters.some(({ table }) => table === "case_assignments")).toBe(false);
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

  it("uses the effective Lead profile and active relationships for supervisory scope", async () => {
    mocks.identity.mockResolvedValue({ effectiveIdentity: { id: "selected-lead", accountStage: "active", roles: ["campus_lead"] } });
    mocks.counselorAssignments = [
      { counselor_group_id: "counselor-a", counselor_group: { id: "counselor-a", active: true, group_type: "counselor_team" } },
    ];
    expect(await getCurrentCampusLeadCoaches()).toEqual([{ id: "coach-team", name: "Coach One & Coach Two", campus: null }]);
    expect(await getCurrentCampusLeadTeamScope()).toEqual({ ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: ["counselor-a"] });
    expect(mocks.filters).toContainEqual({ table: "groups", method: "eq", args: ["group_members.profile_id", "selected-lead"] });
    expect(mocks.filters).toContainEqual({ table: "campus_lead_coach_assignments", method: "is", args: ["ended_at", null] });
    expect(mocks.filters).toContainEqual({ table: "supervision_assignments", method: "is", args: ["ended_at", null] });
  });

});
