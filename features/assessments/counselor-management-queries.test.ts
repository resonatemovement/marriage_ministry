import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(), access: vi.fn(), client: vi.fn(),
  calls: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.identity }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: mocks.access }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.client }));

import { getCounselorAssessmentManagement } from "./counselor-management-queries";

describe("Campus Lead assessment read boundary", () => {
  beforeEach(() => {
    mocks.calls = [];
    mocks.identity.mockReset().mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    mocks.access.mockReset().mockResolvedValue({ kind: "direct", teamId: "lead-team" });
    mocks.client.mockReset().mockImplementation(async () => ({
      rpc: async (name: string) => { mocks.calls.push(name); return { data: [], error: null }; },
      from: (table: string) => {
        mocks.calls.push(table);
        const query = { select: () => query, eq: () => query, in: () => query, order: () => query, then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
        return query;
      },
    }));
  });

  it("loads assessment status only for the selected Lead's direct Case", async () => {
    await expect(getCounselorAssessmentManagement("direct-case", [], true, null)).resolves.toMatchObject({ assessments: [] });
    expect(mocks.access).toHaveBeenCalledWith("direct-case");
    expect(mocks.calls).toContain("assessment_participant_assignments");
  });

  it.each([null, { kind: "supervisory", teamId: "coach-team" }] as const)("denies unrelated or supervised Case assessments before the actor RPC", async (access) => {
    mocks.access.mockResolvedValueOnce(access);
    await expect(getCounselorAssessmentManagement("other-case", [], true, null)).rejects.toThrow("Assessment management is unavailable");
    expect(mocks.client).not.toHaveBeenCalled();
    expect(mocks.calls).toEqual([]);
  });

  it("fails closed when effective scope is unavailable", async () => {
    mocks.access.mockRejectedValueOnce(new Error("scope unavailable"));
    await expect(getCounselorAssessmentManagement("direct-case", [], true, null)).rejects.toThrow("scope unavailable");
    expect(mocks.client).not.toHaveBeenCalled();
  });

  it("preserves normal Campus Lead assessment reads", async () => {
    mocks.identity.mockResolvedValueOnce({ isImpersonating: false, effectiveIdentity: { id: "lead", roles: ["campus_lead"] } });
    await expect(getCounselorAssessmentManagement("direct-case", [], false, null)).resolves.toMatchObject({ assessments: [] });
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.calls).toContain("get_case_assessment_catalog");
  });
});
