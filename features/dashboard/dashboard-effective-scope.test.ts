import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  request: null as null | { isImpersonating: boolean; effectiveIdentity: { id: string; accountStage: string; roles: string[] } },
  filters: [] as { table: string; method: string; args: unknown[] }[],
  failAssignments: false,
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: async () => state.request }));
vi.mock("@/features/intake-requests/alert-queries", () => ({ getIntakeRequestAlerts: vi.fn(async () => ({ alerts: [], error: null })) }));
vi.mock("@/features/people/queries", () => ({ getPeopleRecords: vi.fn(async () => ({ records: [] })) }));
vi.mock("@/features/notifications/homework-completion-admin", () => ({ getHomeworkCompletionNotificationAlerts: vi.fn(async () => ({ alerts: [], error: false })), homeworkNotificationStatusMessage: () => "" }));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentCampusLeadTeamScope: async () => ({ ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: [] }) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({
  rpc: state.rpc,
  from(table: string) {
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "is"]) query[method] = (...args: unknown[]) => {
      state.filters.push({ table, method, args });
      return query;
    };
    const result = () => {
      if (table === "campus_lead_assignments") return { data: [{ campus_id: "allowed-campus", campuses: { active: true } }, { campus_id: "ended-campus", campuses: { active: false } }], error: state.failAssignments ? { message: "denied" } : null };
      if (table === "groups") return { data: [{ id: "allowed-couple" }], error: null };
      if (table === "counseling_cases") return { data: [{ couple_group_id: "allowed-couple", status: "active", case_assignments: [{ assignment_type: "counselor", ended_at: null }] }], error: null };
      if (table === "intake_requests") return { data: null, count: 0, error: null };
      return { data: [], error: null };
    };
    query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return query;
  },
}) }));

import { getCampusLeadDashboardCounts, getDashboardCounselingProgression, getImpersonatedCampusLeadCampusIds } from "./queries";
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

  it("uses selected Lead campuses for all aggregate reads and keeps unrelated data out", async () => {
    const result = await getCampusLeadDashboardCounts();
    expect(result.error).toBeNull();
    expect(result.counts?.currentCases).toBe(1);
    expect(state.filters).toContainEqual({ table: "campus_lead_assignments", method: "eq", args: ["profile_id", "selected-lead"] });
    for (const table of ["groups", "intake_requests"]) expect(state.filters).toContainEqual({ table, method: "in", args: ["campus_id", ["allowed-campus"]] });
    expect(state.filters).toContainEqual({ table: "counseling_cases", method: "in", args: ["couple_group_id", ["allowed-couple"]] });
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
