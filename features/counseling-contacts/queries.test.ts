import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  createServerSupabaseClient: vi.fn(),
  identity: vi.fn(async (): Promise<{ isImpersonating: boolean; effectiveIdentity?: { id: string; roles: string[] } }> => ({ isImpersonating: false })),
  campusAccess: vi.fn(async (caseId: string): Promise<{ kind: "direct" | "supervisory"; teamId: string } | null> => caseId === "case-id" ? { kind: "direct", teamId: "lead-team" } : null),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: state.createServerSupabaseClient }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: vi.fn() }));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: state.campusAccess, getImpersonatedCounselorCaseScope: vi.fn(async () => ({ caseIds: ["case-id"], coupleContactCaseIds: [] })), getImpersonatedCoachCaseScope: vi.fn(async () => ({ caseIds: ["case-id"], coupleContactCaseIds: ["case-id"] })) }));

import { getCounselingContactDetail, getCurrentCoupleCounselor } from "./queries";

describe("counseling contact RPC queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.identity.mockResolvedValue({ isImpersonating: false });
    state.campusAccess.mockImplementation(async (caseId) => caseId === "case-id" ? { kind: "direct", teamId: "lead-team" } : null);
  });

  const coupleRows = () => [
    { group_id: "couple-id", group_name: "Pending Couple invitation", group_type: "couple", assignment_type: "couple", campus_name: "Test Campus", member_id: "female-id", first_name: "Alex", last_name: "Partner", email: "alex@example.test", phone: null, photo_path: null, profile_status: "active", onboarding_completed_at: "2026-01-01T00:00:00Z", roles: ["couple"], gender: "female", case_status: "in_progress" },
    { group_id: "couple-id", group_name: "Pending Couple invitation", group_type: "couple", assignment_type: "couple", campus_name: "Test Campus", member_id: "male-id", first_name: "Jamie", last_name: "Partner", email: "jamie@example.test", phone: null, photo_path: null, profile_status: "active", onboarding_completed_at: "2026-01-01T00:00:00Z", roles: ["couple"], gender: "male", case_status: "in_progress" },
  ];

  function mockContactRows(data: unknown, teamGroup: Record<string, unknown> | null = null) {
    const query = { select: () => query, in: async () => ({ data: teamGroup ? [teamGroup] : [], error: null }) };
    state.createServerSupabaseClient.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data, error: null }), from: vi.fn(() => query) });
  }

  it("invokes contact RPCs through the Supabase client instance", async () => {
    let contactCalls = 0;
    const client = {
      from: vi.fn(() => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) })),
      rpc: vi.fn(function (this: unknown, name: string) {
        if (this !== client) throw new TypeError("RPC lost its client context");
        return Promise.resolve({
          data: name === "get_current_couple_case_counselor"
            ? [{ counseling_case_id: "case-id", counselor_group_id: "group-id", counselor_name: "Counselor Team" }]
            : name === "get_counseling_contact_group" && contactCalls++ === 0
              ? [{ group_id: "group-id", group_name: "Counselor Team", group_type: "counselor_team", member_id: "member-id", member_position: 1, first_name: "Alex", last_name: "Smith", email: "alex@example.test" }]
              : [],
          error: null,
        });
      }),
    };
    state.createServerSupabaseClient.mockResolvedValue(client);

    await expect(getCurrentCoupleCounselor()).resolves.toEqual({ caseId: "case-id", id: "group-id", name: "Alex Smith" });
    await expect(getCounselingContactDetail("case-id", "group-id")).resolves.toBeNull();
    expect(client.rpc.mock.contexts).toEqual([client, client, client]);
  });

  it("resolves the assigned team name from the authorized, persisted-order member projection", async () => {
    const rows = [
      { group_id: "coach-team", group_name: "Legacy Team", group_type: "coach_team", member_id: "adam", member_position: 2, first_name: "Adam", last_name: "West", email: "adam@example.test" },
      { group_id: "coach-team", group_name: "Legacy Team", group_type: "coach_team", member_id: "lynda", member_position: 1, first_name: "Lynda", last_name: "Carter", email: "lynda@example.test" },
    ];
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), is: vi.fn(() => query), order: vi.fn(() => query), limit: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { assigned_group_id: "coach-team" }, error: null })) };
    const suppliedClient = { from: vi.fn(() => query), rpc: vi.fn(async () => ({ data: rows, error: null })) };
    const result = await getCurrentCoupleCounselor("case-id", suppliedClient as never);
    expect(result).toEqual({ caseId: "case-id", id: "coach-team", name: "Lynda Carter & Adam West" });
    expect(query.select).toHaveBeenCalledWith("assigned_group_id");
    expect(query.eq).toHaveBeenCalledWith("counseling_case_id", "case-id");
    expect(query.eq).toHaveBeenCalledWith("assignment_type", "counselor");
    expect(query.is).toHaveBeenCalledWith("ended_at", null);
    expect(suppliedClient.rpc).toHaveBeenCalledWith("get_counseling_contact_group", { target_case_id: "case-id", target_group_id: "coach-team" });
  });

  it("does not request contact details when no active Counselor-of-record assignment exists", async () => {
    const assignment = { select: vi.fn(() => assignment), eq: vi.fn(() => assignment), is: vi.fn(() => assignment), order: vi.fn(() => assignment), limit: vi.fn(() => assignment), maybeSingle: vi.fn(async () => ({ data: null, error: null })) };
    const client = { from: vi.fn(() => assignment), rpc: vi.fn() };

    await expect(getCurrentCoupleCounselor("case-id", client as never)).resolves.toBeNull();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it.each([
    { rows: [
      { group_id: "coach-team", group_name: "Legacy Coach Team", group_type: "coach_team", member_id: "member-two", member_position: 2, first_name: "Jane", last_name: "Smith", email: "jane@example.test" },
      { group_id: "coach-team", group_name: "Legacy Coach Team", group_type: "coach_team", member_id: "member-one", member_position: 1, first_name: "John", last_name: "Smith", email: "john@example.test" },
    ], name: "John & Jane Smith" },
    { rows: [
      { group_id: "coach-team", group_name: "Legacy Coach Team", group_type: "coach_team", member_id: "member-one", member_position: 1, first_name: "John", last_name: "Smith", email: "john@example.test" },
      { group_id: "coach-team", group_name: "Legacy Coach Team", group_type: "coach_team", member_id: "member-two", member_position: 2, first_name: "Jane", last_name: "Williams", email: "jane@example.test" },
    ], name: "John Smith & Jane Williams" },
    { rows: [
      { group_id: "coach-team", group_name: "Legacy Coach Team", group_type: "coach_team", member_id: "member-one", member_position: 1, first_name: "John", last_name: "Smith", email: "john@example.test" },
    ], name: "John Smith" },
  ])("uses the authorized contact projection and stored order for $name", async ({ rows, name }) => {
    const rpc = vi.fn(async () => ({ data: rows, error: null }));
    const assignment = { select: vi.fn(() => assignment), eq: vi.fn(() => assignment), is: vi.fn(() => assignment), order: vi.fn(() => assignment), limit: vi.fn(() => assignment), maybeSingle: vi.fn(async () => ({ data: { assigned_group_id: "coach-team" }, error: null })) };
    const client = { from: vi.fn(() => assignment), rpc };

    await expect(getCurrentCoupleCounselor("case-id", client as never)).resolves.toEqual({ caseId: "case-id", id: "coach-team", name });
    expect(client.from).toHaveBeenCalledWith("case_assignments");
    expect(assignment.select).toHaveBeenCalledWith("assigned_group_id");
    expect(rpc).toHaveBeenCalledWith("get_counseling_contact_group", { target_case_id: "case-id", target_group_id: "coach-team" });
  });

  it("does not expose a contact when the authorized projection returns no assigned members", async () => {
    const assignment = { select: vi.fn(() => assignment), eq: vi.fn(() => assignment), is: vi.fn(() => assignment), order: vi.fn(() => assignment), limit: vi.fn(() => assignment), maybeSingle: vi.fn(async () => ({ data: { assigned_group_id: "coach-team" }, error: null })) };
    const client = { from: vi.fn(() => assignment), rpc: vi.fn(async () => ({ data: [], error: null })) };

    await expect(getCurrentCoupleCounselor("case-id", client as never)).resolves.toBeNull();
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
    expect(rpc).toHaveBeenCalledWith("get_view_as_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("limits impersonated Coach contact links to the supervised Case Couple", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-coach", roles: ["coach"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id", kind: "couple" });
    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("get_view_as_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("keeps a Campus Lead's View As contact access limited to its direct Case Couple", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.campusAccess.mockImplementation(async (caseId) => caseId === "case-id" ? { kind: "direct", teamId: "lead-team" } : null);
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id" });
    await expect(getCounselingContactDetail("case-id", "other-group")).resolves.toBeNull();
    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("get_view_as_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("denies a supervised Campus Lead case at the existing direct-care boundary", async () => {
    const rpc = vi.fn();
    state.campusAccess.mockResolvedValue({ kind: "supervisory", teamId: "coach-team" });
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("denies a Campus Lead outside the authorized case scope before loading contact details", async () => {
    const rpc = vi.fn();
    state.campusAccess.mockResolvedValue(null);
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(), rpc });

    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["counselor", "coach"] as const)("keeps impersonated %s contact access inside its existing case allowlist", async (role) => {
    const rpc = vi.fn().mockResolvedValue({ data: coupleRows(), error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: `selected-${role}`, roles: [role] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toMatchObject({ id: "couple-id" });
    await expect(getCounselingContactDetail("other-case", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("get_view_as_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("routes View As through the subject-scoped RPC while direct login retains the original RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { couple_group_id: "couple-id" }, error: null })) };
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-coach", roles: ["coach"] } });
    state.createServerSupabaseClient.mockResolvedValue({ from: vi.fn(() => query), rpc });

    await expect(getCounselingContactDetail("case-id", "couple-id")).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("get_view_as_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });

    state.identity.mockResolvedValue({ isImpersonating: false });
    await getCounselingContactDetail("case-id", "couple-id");
    expect(rpc).toHaveBeenLastCalledWith("get_counseling_contact_group", { target_case_id: "case-id", target_group_id: "couple-id" });
  });
});
