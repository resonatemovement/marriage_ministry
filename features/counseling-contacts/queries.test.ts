import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ createServerSupabaseClient: vi.fn(), identity: vi.fn(async (): Promise<{ isImpersonating: boolean; effectiveIdentity?: { id: string; roles: string[] } }> => ({ isImpersonating: false })) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: state.createServerSupabaseClient }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: vi.fn() }));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: vi.fn(async (caseId: string) => caseId === "case-id" ? { kind: "direct", teamId: "lead-team" } : null), getImpersonatedCounselorCaseScope: vi.fn(async () => ({ caseIds: ["case-id"], coupleContactCaseIds: [] })), getImpersonatedCoachCaseScope: vi.fn(async () => ({ caseIds: ["case-id"], coupleContactCaseIds: ["case-id"] })) }));

import { getCounselingContactDetail, getCurrentCoupleCounselor } from "./queries";

describe("counseling contact RPC queries", () => {
  beforeEach(() => { vi.clearAllMocks(); state.identity.mockResolvedValue({ isImpersonating: false }); });

  const coupleRows = () => [
    { group_id: "couple-id", group_name: "Pending Couple invitation", group_type: "couple", assignment_type: "couple", campus_name: "Test Campus", member_id: "female-id", first_name: "Alex", last_name: "Partner", email: "alex@example.test", phone: null, photo_path: null, profile_status: "active", onboarding_completed_at: "2026-01-01T00:00:00Z", roles: ["couple"], gender: "female", case_status: "in_progress" },
    { group_id: "couple-id", group_name: "Pending Couple invitation", group_type: "couple", assignment_type: "couple", campus_name: "Test Campus", member_id: "male-id", first_name: "Jamie", last_name: "Partner", email: "jamie@example.test", phone: null, photo_path: null, profile_status: "active", onboarding_completed_at: "2026-01-01T00:00:00Z", roles: ["couple"], gender: "male", case_status: "in_progress" },
  ];

  function mockContactRows(data: unknown, teamGroup: Record<string, unknown> | null = null) {
    const query = { select: () => query, in: async () => ({ data: teamGroup ? [teamGroup] : [], error: null }) };
    state.createServerSupabaseClient.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data, error: null }), from: vi.fn(() => query) });
  }

  it("invokes contact RPCs through the Supabase client instance", async () => {
    const client = {
      from: vi.fn(() => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) })),
      rpc: vi.fn(function (this: unknown, name: string) {
        if (this !== client) throw new TypeError("RPC lost its client context");
        return Promise.resolve({
          data: name === "get_current_couple_case_counselor"
            ? [{ counseling_case_id: "case-id", counselor_group_id: "group-id", counselor_name: "Counselor Team" }]
            : [],
          error: null,
        });
      }),
    };
    state.createServerSupabaseClient.mockResolvedValue(client);

    await expect(getCurrentCoupleCounselor()).resolves.toEqual({ caseId: "case-id", id: "group-id", name: "Counselor Team" });
    await expect(getCounselingContactDetail("case-id", "group-id")).resolves.toBeNull();
    expect(client.rpc.mock.contexts).toEqual([client, client]);
  });

  it("resolves the assigned team name from ordered registered and pending member names without loading inline contact cards", async () => {
    const team = { name: "Legacy Team", group_type: "coach_team", group_members: [{ ended_at: null, member_position: 2, profile: { id: "adam", first_name: "Adam", last_name: "West", email: "adam@example.test" } }], invitations: [{ id: "pending-lynda", member_position: 1, first_name: "Lynda", last_name: "Carter", email: "lynda@example.test", status: "pending" }] };
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), is: vi.fn(() => query), order: vi.fn(() => query), limit: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { assigned_group_id: "coach-team", assigned_group: team }, error: null })) };
    const suppliedClient = { from: vi.fn(() => query) };
    const result = await getCurrentCoupleCounselor("case-id", suppliedClient as never);
    expect(result).toEqual({ caseId: "case-id", id: "coach-team", name: "Lynda Carter & Adam West" });
  });

  it("derives Couple identity from the ordered participant profiles instead of the stale invitation group name", async () => {
    mockContactRows(coupleRows());

    const detail = await getCounselingContactDetail("case-id", "couple-id");

    expect(detail?.name).toBe("Jamie Partner & Alex Partner");
    expect(detail?.members.map(({ id, gender }) => [id, gender])).toEqual([
      ["male-id", "male"],
      ["female-id", "female"],
    ]);
  });

  it("uses the authoritative contact completion timestamp even when the contact projection lacks campus ID", async () => {
    mockContactRows(coupleRows());

    const detail = await getCounselingContactDetail("case-id", "couple-id");

    expect(detail?.members.every((member) => member.onboardingComplete && member.onboardingStatus === "Onboarding Complete")).toBe(true);
  });

  it("keeps an explicit missing completion timestamp incomplete", async () => {
    mockContactRows(coupleRows().map((row) => ({ ...row, onboarding_completed_at: null })));

    const detail = await getCounselingContactDetail("case-id", "couple-id");

    expect(detail?.members.every((member) => !member.onboardingComplete && member.onboardingStatus === "Onboarding Incomplete")).toBe(true);
  });

  it("keeps onboarding completion independent from account deactivation", async () => {
    mockContactRows(coupleRows().map((row) => ({ ...row, profile_status: "deactivated" })));

    const detail = await getCounselingContactDetail("case-id", "couple-id");

    expect(detail?.members.every((member) => member.accountStatus === "Deactivated" && member.onboardingComplete)).toBe(true);
  });

  it("does not claim incomplete onboarding when the authorized query omits the authoritative timestamp field", async () => {
    mockContactRows(coupleRows().map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "onboarding_completed_at"))));

    await expect(getCounselingContactDetail("case-id", "couple-id")).rejects.toThrow("Counseling contact onboarding status is unavailable");
  });

  it("uses current member names rather than the stale RPC team label", async () => {
    mockContactRows(coupleRows().map((row) => ({ ...row, group_id: "team-id", group_name: "Counselor Team", group_type: "counselor_team", assignment_type: "counselor" })));

    const detail = await getCounselingContactDetail("case-id", "team-id");

    expect(detail?.name).toBe("Alex & Jamie Partner");
    expect(detail?.kind).toBe("team");
  });

  it("limits impersonated Counselor contact links to the assigned Case Couple", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-counselor", roles: ["counselor"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id", kind: "couple" });
    await expect(getCounselingContactDetail("case-id", "other-group")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("limits impersonated Coach contact links to the supervised Case Couple", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-coach", roles: ["coach"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id", kind: "couple" });
    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("limits an impersonated Campus Lead to its direct Case Couple before the actor RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id" });
    await expect(getCounselingContactDetail("case-id", "other-group")).resolves.toBeNull();
    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
