import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  request: { isImpersonating: true, effectiveIdentity: { id: "selected-lead", accountStage: "active", roles: ["campus_lead"] } } as { isImpersonating: boolean; effectiveIdentity: { id: string; accountStage: string; roles: string[] } } | null,
  scope: { ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: ["counselor-team"] },
  rows: [] as { assigned_group_id: string }[],
  error: null as null | { message: string },
  sessionCaseId: "case-1" as string | null,
  sessionError: null as null | { message: string },
  filters: [] as [string, unknown][],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: vi.fn(async () => mocks.request) }));
vi.mock("./workspace-queries", () => ({ getCurrentCampusLeadTeamScope: vi.fn(async () => mocks.scope) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ from: (table: string) => {
  mocks.filters.push(["table", table]);
  const query = { select: (value: string) => { mocks.filters.push(["select", value]); return query; }, eq: (key: string, value: unknown) => { mocks.filters.push([key, value]); return query; }, is: (key: string, value: unknown) => { mocks.filters.push([key, value]); return query; }, in: (key: string, value: unknown) => { mocks.filters.push([key, value]); return Promise.resolve({ data: mocks.rows, error: mocks.error }); }, maybeSingle: async () => ({ data: mocks.sessionCaseId ? { counseling_case_id: mocks.sessionCaseId } : null, error: mocks.sessionError }) };
  return query;
} }) ) }));

import { getImpersonatedCampusLeadCaseAccess, isCaseInImpersonatedCounselorScope, isCaseSessionInImpersonatedCounselorScope } from "./view-as-scope";
import { getCurrentCampusLeadTeamScope } from "./workspace-queries";

describe("effective Campus Lead Case authorization", () => {
  beforeEach(() => {
    vi.mocked(getCurrentCampusLeadTeamScope).mockImplementation(async () => mocks.scope);
    mocks.request = { isImpersonating: true, effectiveIdentity: { id: "selected-lead", accountStage: "active", roles: ["campus_lead"] } };
    mocks.scope = { ownTeamIds: ["lead-team"], coachTeamIds: ["coach-team"], counselorTeamIds: ["counselor-team"] };
    mocks.rows = []; mocks.error = null; mocks.sessionCaseId = "case-1"; mocks.sessionError = null; mocks.filters = [];
  });

  it.each([["lead-team", "direct"], ["coach-team", "supervisory"], ["counselor-team", "supervisory"]] as const)("classifies an active %s assignment as %s", async (teamId, kind) => {
    mocks.rows = [{ assigned_group_id: teamId }];
    expect(await getImpersonatedCampusLeadCaseAccess("case-1")).toEqual({ kind, teamId });
    expect(mocks.filters).toContainEqual(["counseling_case_id", "case-1"]);
    expect(mocks.filters).toContainEqual(["assignment_type", "counselor"]);
    expect(mocks.filters).toContainEqual(["ended_at", null]);
    expect(mocks.filters).toContainEqual(["assigned_group_id", ["lead-team", "coach-team", "counselor-team"]]);
  });

  it("denies an unrelated or ended assignment", async () => {
    expect(await getImpersonatedCampusLeadCaseAccess("other-case")).toBeNull();
  });

  it("denies missing, inactive, or unsigned effective identities before querying", async () => {
    mocks.request = null;
    expect(await getImpersonatedCampusLeadCaseAccess("case-1")).toBeNull();
    mocks.request = { isImpersonating: true, effectiveIdentity: { id: "selected-lead", accountStage: "inactive", roles: ["campus_lead"] } };
    expect(await getImpersonatedCampusLeadCaseAccess("case-1")).toBeNull();
    mocks.request.effectiveIdentity.accountStage = "active";
    mocks.request.isImpersonating = false;
    expect(await getImpersonatedCampusLeadCaseAccess("case-1")).toBeNull();
    expect(mocks.filters).toEqual([]);
  });

  it("denies an empty effective team scope", async () => {
    mocks.scope = { ownTeamIds: [], coachTeamIds: [], counselorTeamIds: [] };
    expect(await getImpersonatedCampusLeadCaseAccess("case-1")).toBeNull();
    expect(mocks.filters).toEqual([]);
  });

  it("fails closed on an assignment query error", async () => {
    mocks.error = { message: "unavailable" };
    await expect(getImpersonatedCampusLeadCaseAccess("case-1")).rejects.toThrow("assignments are unavailable");
  });

  it("fails closed when effective team scope cannot be loaded", async () => {
    vi.mocked(getCurrentCampusLeadTeamScope).mockRejectedValueOnce(new Error("scope unavailable"));
    await expect(getImpersonatedCampusLeadCaseAccess("case-1")).rejects.toThrow("scope unavailable");
    expect(mocks.filters).toEqual([]);
  });

  it("applies direct-only scope to document, material, and assessment helper reads", async () => {
    mocks.rows = [{ assigned_group_id: "lead-team" }];
    expect(await isCaseInImpersonatedCounselorScope("case-1")).toBe(true);
    expect(await isCaseSessionInImpersonatedCounselorScope("session-1")).toBe(true);
    expect(mocks.filters).toContainEqual(["table", "case_sessions"]);
    mocks.rows = [{ assigned_group_id: "coach-team" }];
    expect(await isCaseInImpersonatedCounselorScope("case-1")).toBe(false);
    expect(await isCaseSessionInImpersonatedCounselorScope("session-1")).toBe(false);
  });

  it("denies a missing or failed parent Session lookup before assignment and content reads", async () => {
    mocks.sessionCaseId = null;
    expect(await isCaseSessionInImpersonatedCounselorScope("missing-session")).toBe(false);
    mocks.sessionCaseId = "case-1";
    mocks.sessionError = { message: "unavailable" };
    expect(await isCaseSessionInImpersonatedCounselorScope("failed-session")).toBe(false);
    expect(mocks.filters).not.toContainEqual(["table", "case_assignments"]);
  });
});
