import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ identity: vi.fn(), scope: vi.fn(), coachScope: vi.fn(), from: vi.fn(), row: { counseling_case_id: "case-a" } as { counseling_case_id: string } | null, error: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ from: state.from }) }));
vi.mock("./workspace-queries", () => ({ getCounselorCaseScope: state.scope, getCurrentCoachCaseScope: state.coachScope }));

import { isCaseInImpersonatedCoachScope, isCaseInImpersonatedCounselorScope, isCaseSessionInImpersonatedCounselorScope } from "./view-as-scope";

describe("View As Counselor direct-read scope", () => {
  beforeEach(() => {
    state.identity.mockReset().mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-counselor", roles: ["counselor"] } });
    state.scope.mockReset().mockResolvedValue({ caseIds: ["case-a"], coupleContactCaseIds: [] });
    state.coachScope.mockReset().mockResolvedValue({ caseIds: ["coach-case"], coupleContactCaseIds: [] });
    state.row = { counseling_case_id: "case-a" };
    state.error = null;
    state.from.mockReset().mockImplementation(() => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({ data: state.row, error: state.error })),
      };
      return query;
    });
  });

  it("allows only the selected Counselor's active assigned case and uses the signed effective identity", async () => {
    await expect(isCaseInImpersonatedCounselorScope("case-a")).resolves.toBe(true);
    await expect(isCaseInImpersonatedCounselorScope("case-b")).resolves.toBe(false);
    expect(state.scope).toHaveBeenCalledWith("selected-counselor");
  });

  it("checks a direct Session URL against its parent Case assignment", async () => {
    await expect(isCaseSessionInImpersonatedCounselorScope("session-a")).resolves.toBe(true);
    state.row = { counseling_case_id: "case-b" };
    await expect(isCaseSessionInImpersonatedCounselorScope("session-b")).resolves.toBe(false);
    expect(state.from).toHaveBeenCalledWith("case_sessions");
  });

  it("fails closed for empty scope, lookup failure, and a non-Counselor impersonation", async () => {
    state.scope.mockResolvedValue({ caseIds: [], coupleContactCaseIds: [] });
    await expect(isCaseInImpersonatedCounselorScope("case-a")).resolves.toBe(false);
    state.scope.mockRejectedValue(new Error("scope unavailable"));
    await expect(isCaseInImpersonatedCounselorScope("case-a")).rejects.toThrow("scope unavailable");
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-couple", roles: ["couple"] } });
    await expect(isCaseInImpersonatedCounselorScope("case-a")).resolves.toBe(false);
    expect(state.scope).toHaveBeenCalledTimes(2);
  });

  it("does not alter normal non-impersonated reads", async () => {
    state.identity.mockResolvedValue({ isImpersonating: false, effectiveIdentity: { id: "counselor", roles: ["counselor"] } });
    await expect(isCaseInImpersonatedCounselorScope("case-a")).resolves.toBe(true);
    expect(state.scope).not.toHaveBeenCalled();
  });

  it("uses the selected Coach's direct case scope", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-coach", roles: ["coach"] } });
    await expect(isCaseInImpersonatedCoachScope("coach-case")).resolves.toBe(true);
    await expect(isCaseInImpersonatedCoachScope("other-case")).resolves.toBe(false);
    expect(state.coachScope).toHaveBeenCalledTimes(2);
  });
});
