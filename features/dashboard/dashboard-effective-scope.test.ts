import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  request: null as null | { isImpersonating: boolean; effectiveIdentity: { id: string; accountStage: string; roles: string[] } },
  filters: [] as { table: string; method: string; args: unknown[] }[],
  failAssignments: false,
  adminRole: "admin",
  rpc: vi.fn(),
  oversight: { campusIds: ["allowed-campus"], teams: [], rows: [
    { couple_group_id: "allowed-couple", counseling_case_id: "active-case", case_status: "active", assigned_teams: [{ assignment_type: "counselor", ended_at: null }] },
    { couple_group_id: "allowed-couple", counseling_case_id: "active-case", case_status: "active", assigned_teams: [{ assignment_type: "counselor", ended_at: null }] },
    { couple_group_id: "matched-couple", counseling_case_id: "matched-case", case_status: "matched", assigned_teams: [] },
    { couple_group_id: "finished-couple", counseling_case_id: "finished-case", case_status: "finished", assigned_teams: [{ assignment_type: "counselor", ended_at: null }] },
  ] },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: async () => state.request }));
vi.mock("@/features/intake-requests/alert-queries", () => ({ getIntakeRequestAlerts: vi.fn(async () => ({ alerts: [], error: null })) }));
vi.mock("@/features/people/queries", () => ({ getPeopleRecords: vi.fn(async () => ({ records: [] })) }));
vi.mock("@/features/notifications/homework-completion-admin", () => ({ getHomeworkCompletionNotificationAlerts: vi.fn(async () => ({ alerts: [], error: false })), homeworkNotificationStatusMessage: () => "" }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({
  getCurrentCampusLeadOversight: async () => state.request?.effectiveIdentity.accountStage === "active" && state.request.effectiveIdentity.roles.includes("campus_lead") && !state.failAssignments ? state.oversight : { campusIds: [], rows: [], teams: [] },
}));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentCampusLeadTeamScope: async () => ({ ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: [] }) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({
  auth: { getClaims: async () => ({ data: { claims: { sub: "admin-id" } }, error: null }) },
  rpc: state.rpc,
  from(table: string) {
    const query: Record<string, unknown> = {};
    let status: string | undefined;
    for (const method of ["select", "eq", "in", "is"]) query[method] = (...args: unknown[]) => {
      state.filters.push({ table, method, args });
      if (table === "intake_requests" && method === "eq" && args[0] === "status") status = String(args[1]);
      return query;
    };
    const result = () => {
      if (table === "campus_lead_assignments") return { data: [{ campus_id: "allowed-campus", campuses: { active: true } }, { campus_id: "ended-campus", campuses: { active: false } }], error: state.failAssignments ? { message: "denied" } : null };
      if (table === "intake_requests") return { data: null, count: ({ ready_for_review: 2, under_review: 4, ready_to_invite: 1 } as Record<string, number>)[status ?? ""] ?? 0, error: null };
      if (table === "profiles") return { data: { status: "active" }, error: null };
      if (table === "profile_roles") return { data: [{ role: state.adminRole }], error: null };
      return { data: [], error: null };
    };
    query.maybeSingle = async () => result();
    query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return query;
  },
}) }));

import { getAdminDashboardCounts, getCampusLeadDashboardCounts, getDashboardCounselingProgression, getImpersonatedCampusLeadCampusIds } from "./queries";
import { getDashboardTeamAvailability } from "./team-availability-queries";
import { getIntakeRequestAlerts } from "@/features/intake-requests/alert-queries";
import { getDashboardAttentionItems } from "./queries";

describe("impersonated Campus Lead Dashboard reads", () => {
  beforeEach(() => {
    state.filters.length = 0;
    state.failAssignments = false;
    state.rpc.mockReset();
    state.request = { isImpersonating: true, effectiveIdentity: { id: "selected-lead", accountStage: "active", roles: ["campus_lead"] } };
  });

  it("counts Admin and Super Admin Intake metrics by their exact current statuses", async () => {
    state.request = null;
    for (const role of ["admin", "super_admin"]) {
      state.adminRole = role;
      state.filters.length = 0;
      const result = await getAdminDashboardCounts();
      expect(result.error).toBeNull();
      expect(result.counts).toMatchObject({ newIntakeRequests: 2, underReviewIntakes: 4, openIntakeRequests: 7 });
      expect(state.filters.filter(({ table, method }) => table === "intake_requests" && method === "eq").map(({ args }) => args)).toEqual([
        ["status", "ready_for_review"], ["status", "under_review"], ["status", "ready_to_invite"],
      ]);
      expect(state.filters.some(({ table, method }) => table === "intake_requests" && method === "in")).toBe(false);
    }
  });

  it("counts verified affiliation projection rows once and campus-scopes each Intake status", async () => {
    const result = await getCampusLeadDashboardCounts();
    expect(result.error).toBeNull();
    expect(result.counts).toMatchObject({ currentCases: 3, activeCouples: 1, completedCouples: 1, unassignedCouples: 1, newIntakeRequests: 2, underReviewIntakes: 4, openIntakeRequests: 7 });
    const intakeFilters = state.filters.filter(({ table, method }) => table === "intake_requests" && method === "in");
    expect(intakeFilters).toHaveLength(3);
    for (const filter of intakeFilters) expect(filter).toMatchObject({ method: "in", args: ["campus_id", ["allowed-campus"]] });
    expect(state.filters.some(({ table }) => table === "groups" || table === "counseling_cases")).toBe(false);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("fails closed on absent, invalid, or failed effective scope", async () => {
    state.request = null;
    expect(await getImpersonatedCampusLeadCampusIds()).toBeNull();
    state.request = { isImpersonating: true, effectiveIdentity: { id: "selected-lead", accountStage: "inactive", roles: ["campus_lead"] } };
    expect((await getCampusLeadDashboardCounts()).error).toBe("unauthorized");
    state.request.effectiveIdentity.accountStage = "active";
    state.failAssignments = true;
    expect((await getCampusLeadDashboardCounts()).error).toBe("unauthorized");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("never calls actor-wide progression RPC during impersonation", async () => {
    expect((await getDashboardCounselingProgression(false)).error).toBe("unavailable");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("requests attention only for the selected Lead's active campus", async () => {
    state.rpc.mockResolvedValue({ data: [], error: null });
    const result = await getDashboardAttentionItems({ id: "selected-lead", roles: ["campus_lead"], workspaces: ["campus_lead"] });
    expect(result.error).toBeNull();
    expect(result.items).toEqual([]);
    expect(getIntakeRequestAlerts).toHaveBeenCalledWith("allowed-campus");
    expect(getIntakeRequestAlerts).toHaveBeenCalledTimes(1);
    expect(state.filters).toContainEqual({ table: "campus_lead_assignments", method: "eq", args: ["profile_id", "selected-lead"] });
    expect(state.filters).toContainEqual({ table: "groups", method: "select", args: ["id,campus_id,group_members!inner(profile_id,ended_at)"] });
  });

  it("returns successful empty Admin and Super Admin attention results without marking them unavailable", async () => {
    state.request = null;
    for (const role of ["admin", "super_admin"]) {
      const result = await getDashboardAttentionItems({ id: "staff", roles: [role], workspaces: ["admin"] });
      expect(result).toEqual({ items: [], error: null });
    }
  });

  it("preserves genuine Campus Lead query failures as unavailable", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "query failed" } });
    const result = await getDashboardAttentionItems({ id: "selected-lead", roles: ["campus_lead"], workspaces: ["campus_lead"] });
    expect(result).toEqual({ items: null, error: "unavailable" });
  });

  it("filters actor-visible team availability to active effective-team relationships", async () => {
    state.rpc.mockResolvedValue({ data: [
      { team_id: "lead-team", team_name: "Own", team_type: "campus_lead_team", accepting_new_couples: true, couple_count: 1 },
      { team_id: "coach-team", team_name: "Supervised", team_type: "coach_team", accepting_new_couples: true, couple_count: 0 },
      { team_id: "unrelated-team", team_name: "Unrelated", team_type: "coach_team", accepting_new_couples: true, couple_count: 0 },
    ], error: null });
    const result = await getDashboardTeamAvailability();
    expect(result.error).toBeNull();
    expect(result.teams?.map((team) => team.id)).toEqual(["coach-team", "lead-team"]);
  });
});
