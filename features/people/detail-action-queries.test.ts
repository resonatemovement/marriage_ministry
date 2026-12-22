import { beforeEach, describe, expect, it, vi } from "vitest";
import { availablePeopleDetailActions } from "./detail-actions-model";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getClaims: vi.fn(),
  groupFilters: [] as Array<{ column: string; value: unknown }>,
  actorCampuses: ["campus-1"],
  affiliations: new Map<string, { campusId: string; name: string }[]>(),
  supervisionRows: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCampusLeadCampusIds: async () => mocks.actorCampuses }));
vi.mock("./couple-campuses", () => ({ getAuthorizedCoupleCampuses: async () => mocks.affiliations }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: mocks.from,
    rpc: mocks.rpc,
    auth: { getClaims: mocks.getClaims },
  }),
}));

function query(data: unknown, table: string) {
  const result = { data, error: null };
  const groupTypes: unknown[] = [];
  const resolved = () => ({ ...result, data: table === "groups" && groupTypes.length && Array.isArray(result.data) ? result.data.filter((row) => { const groupType = (row as { group_type?: unknown }).group_type; return groupType === undefined || groupTypes.includes(groupType); }) : result.data });
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      if (table === "groups") mocks.groupFilters.push({ column, value });
      if (table === "groups" && column === "group_type") groupTypes.push(value);
      return builder;
    },
    is: () => builder,
    order: () => builder,
    maybeSingle: async () => resolved(),
    then: (resolve: (value: ReturnType<typeof resolved>) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(resolved()).then(resolve, reject),
  };
  return builder;
}

const coachTeam = {
  kind: "group" as const,
  id: "coach-team-id",
  type: "coaches" as const,
  name: "Coach Team",
  campusId: "campus-1",
  campus: "Fremont",
  updatedAt: "2026-11-01T00:00:00Z",
  members: [],
  counselingStatus: null,
  activeAssignmentCount: 0,
  assignmentSummary: "No active assignments",
  coachAssignment: null,
  counselorAssignment: null,
  campusLeadAssignment: null,
  supervisionSummary: "Not applicable",
  operationalStatuses: [],
  assignedCouples: [],
};

describe("Campus Lead assignment candidate query", () => {
  beforeEach(() => {
    mocks.from.mockReset();
    mocks.rpc.mockReset();
    mocks.getClaims.mockReset();
    mocks.groupFilters.length = 0;
    mocks.actorCampuses = ["campus-1"];
    mocks.affiliations = new Map();
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "lead-profile-id" } }, error: null });
    mocks.from.mockImplementation((table: string) => query(table === "campuses" ? [{ id: "campus-1", name: "Fremont", active: true }] : table === "groups" ? null : [], table));
  });

  it("uses the scoped RPC for Couple identities and does not query unassigned Couple profiles", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        couple_group_id: "eligible-couple-id",
        group_name: "Stale group label",
        assignment_eligible: true,
        partners: [
          { firstName: "Ellen", lastName: "Parker", gender: "female" },
          { firstName: "Matt", lastName: "Murdock", gender: "male" },
        ],
      }],
      error: null,
    });
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");

    const context = await getPeopleDetailActionContext(coachTeam, "campus_lead");

    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_assignment_candidates", { target_campus_id: "campus-1" });
    expect(context.eligibleCouples).toEqual([{ id: "eligible-couple-id", name: "Matt Murdock & Ellen Parker" }]);
    expect(mocks.groupFilters).not.toContainEqual({ column: "group_type", value: "couple" });
    expect(mocks.from).not.toHaveBeenCalledWith("invitations");
  });

  it("leaves the Admin candidate query contract on its existing profile-backed path", async () => {
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");

    await getPeopleDetailActionContext(coachTeam, "admin");

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.groupFilters).toContainEqual({ column: "group_type", value: "couple" });
    expect(mocks.from).toHaveBeenCalledWith("invitations");
  });

  it("excludes Hayward-only James Bond & Ann Johnson but offers a verified split-campus Couple for the Fremont Coach team", async () => {
    const hayward = "bond-johnson";
    const split = "split-couple";
    mocks.affiliations = new Map([
      [hayward, [{ campusId: "campus-2", name: "Hayward" }]],
      [split, [{ campusId: "campus-2", name: "Hayward" }, { campusId: "campus-1", name: "Fremont" }]],
    ]);
    const couple = (id: string, first: string, second: string) => ({ id, name: "Stale group name", group_members: [first, second].map((name, index) => ({ ended_at: null, profile: { status: "active", onboarding_completed_at: "2026-12-01", first_name: name, last_name: id === hayward ? name === "James" ? "Bond" : "Johnson" : "Partner", email: `${name.toLowerCase()}@example.test`, campus_id: id === split && index === 1 ? "campus-1" : "campus-2", phone: "5105550101", photo_path: "avatar.avif" } })), counseling_cases: { case_assignments: [] } });
    mocks.from.mockImplementation((table: string) => query(table === "groups" ? [couple(hayward, "James", "Ann"), couple(split, "Alex", "Sam")] : [], table));
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext(coachTeam, "admin");
    expect(context.eligibleCouples.map((candidate) => candidate.id)).toEqual([split]);
    expect(context.eligibleCouples[0]?.name).toContain("Alex");
    expect(mocks.from).toHaveBeenCalledWith("groups");
  });

  it("enables pre-Case Couple assignment from scoped candidates and campus-affiliated ready teams", async () => {
    mocks.rpc.mockImplementation((name: string) => Promise.resolve({ data: name === "get_campus_lead_assignment_candidates" ? [{ couple_group_id: "couple-1", assignment_eligible: true }] : [{ team_id: "coach-1", team_type: "coach_team", campus_id: "campus-1", team_name: "Ready Coach", active_members: [1, 2].map((id) => ({ account_status: "active", onboarding_completed_at: null, first_name: `Coach ${id}`, last_name: "Team", email: `coach${id}@example.test`, phone: "5105550101", photo_path: "photo" })), pending_invitations: [] }], error: null }));
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext({ ...coachTeam, id: "couple-1", type: "couples" }, "campus_lead");

    expect(context.coupleAssignmentReady).toBe(true);
    expect(availablePeopleDetailActions({ ...coachTeam, id: "couple-1", type: "couples" }, context)).toEqual(["assign-team"]);
    expect(context.eligibleCounselingTeams).toEqual([{ id: "coach-1", name: "Coach 1 & Coach 2 Team", campus: "Fremont", campusId: "campus-1", type: "coach", active: true }]);
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_assignment_candidates", { target_campus_id: "campus-1" });
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_team_directory", { target_campus_id: "campus-1" });
    expect(mocks.from).not.toHaveBeenCalledWith("invitations");
  });

  it("offers teams in both shared campuses but lists a Couple once", async () => {
    mocks.actorCampuses = ["campus-1", "campus-2"];
    mocks.from.mockImplementation((table: string) => query(table === "campuses" ? [{ id: "campus-1", name: "Fremont", active: true }, { id: "campus-2", name: "Hayward", active: true }] : table === "groups" ? null : [], table));
    mocks.rpc.mockImplementation((name: string, args: { target_campus_id: string }) => Promise.resolve(name === "get_campus_lead_assignment_candidates"
      ? { data: [{ couple_group_id: "couple-1", group_name: "Alex & Sam", assignment_eligible: true, partners: [] }], error: null }
      : { data: [{ team_id: `coach-${args.target_campus_id}`, team_type: "coach_team", campus_id: args.target_campus_id, team_name: "Ready Coach", active_members: [1, 2].map((id) => ({ account_status: "active", onboarding_completed_at: null, first_name: `Coach ${id}`, last_name: "Team", email: `coach${id}@example.test`, phone: "5105550101", photo_path: "photo" })), pending_invitations: [] }], error: null }));
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext({ ...coachTeam, id: "couple-1", type: "couples", campusIds: ["campus-1", "campus-2"] }, "campus_lead");
    expect(context.eligibleCouples).toHaveLength(1);
    expect(context.eligibleCounselingTeams.map((team) => [team.campusId, team.campus])).toEqual([["campus-1", "Fremont"], ["campus-2", "Hayward"]]);
  });

  it("keeps Assign available for a previously assigned, ready Couple when the candidate RPC excludes it", async () => {
    mocks.rpc.mockImplementation((name: string) => Promise.resolve({ data: name === "get_campus_lead_assignment_candidates" ? [] : [], error: null }));
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const assignedCouple = { ...coachTeam, id: "couple-1", type: "couples" as const, counselorAssignment: "Current Team", counselorTeamId: "current-team", members: [{ onboardingComplete: true }, { onboardingComplete: true }] };
    const context = await getPeopleDetailActionContext(assignedCouple as unknown as Parameters<typeof getPeopleDetailActionContext>[0], "campus_lead");

    expect(context.coupleAssignmentReady).toBe(true);
    expect(context.currentCounselorTeam?.name).toBe("Current Team");
    expect(availablePeopleDetailActions(assignedCouple as unknown as Parameters<typeof getPeopleDetailActionContext>[0], context)).toEqual(["reassign-team"]);
  });

  it("uses both Campus Lead team members for self-assignment readiness", async () => {
    let groupReads = 0;
    mocks.from.mockImplementation((table: string) => table === "groups" ? query(++groupReads === 1
      ? { id: "lead-team", group_members: [{ ended_at: null, profile: { status: "active" } }] }
      : { id: "lead-team", name: "Lead Team", group_type: "campus_lead_team", active: true, campus: { id: "campus-1", name: "Fremont" }, group_members: [1, 2].map(() => ({ ended_at: null, profile: { status: "active" } })), invitations: [] }, table) : query([], table));
    mocks.rpc.mockResolvedValue({ data: [{ couple_group_id: "couple-1", assignment_eligible: true }], error: null });
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext({ ...coachTeam, id: "couple-1", type: "couples" }, "campus_lead");

    expect(groupReads).toBe(2);
    expect(context.selfTarget?.id).toBe("lead-team");
    expect(context.eligibleCounselingTeams[0]?.id).toBe("lead-team");
  });
});

describe("Coach/Counselor supervision candidates", () => {
  beforeEach(() => {
    mocks.from.mockReset();
    mocks.rpc.mockReset();
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "admin-profile-id" } }, error: null });
    const readyTeam = (id: string, groupType: "coach_team" | "counselor_team", campusId: string, campusName: string) => ({
      id, group_type: groupType, active: true, campus: { id: campusId, name: campusName },
      group_members: [{ ended_at: null, profile: { status: "active" } }, { ended_at: null, profile: { status: "active" } }],
      invitations: [],
    });
    const teams = [
      readyTeam("john-wu-team", "counselor_team", "fremont", "Fremont"),
      readyTeam("hayward-counselor", "counselor_team", "hayward", "Hayward"),
      readyTeam("additional-hayward-counselor", "counselor_team", "hayward", "Hayward"),
      readyTeam("hayward-coach", "coach_team", "hayward", "Hayward"),
      readyTeam("fremont-coach", "coach_team", "fremont", "Fremont"),
    ];
    mocks.supervisionRows = [];
    mocks.from.mockImplementation((table: string) => query(table === "groups" ? teams : table === "supervision_assignments" ? mocks.supervisionRows : table === "campuses" ? [{ id: "hayward", name: "Hayward", active: true }, { id: "fremont", name: "Fremont", active: true }] : [], table));
  });

  it("offers only same-campus Counselor teams to a Coach and same-campus Coach teams to a Counselor", async () => {
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const haywardCoach = { ...coachTeam, campusId: "hayward", campus: "Hayward" };
    const coachContext = await getPeopleDetailActionContext(haywardCoach, "admin");
    expect(coachContext.counselorTeams.map(({ id }) => id)).toEqual(["hayward-counselor", "additional-hayward-counselor"]);

    const counselorDetail = { ...coachTeam, id: "counselor-team", type: "counselors" as const, campusId: "hayward", campus: "Hayward" };
    const counselorContext = await getPeopleDetailActionContext(counselorDetail, "admin");
    expect(counselorContext.coachTeams.map(({ id }) => id)).toEqual(["hayward-coach"]);
  });

  it("keeps multi-campus team eligibility when either campus overlaps", async () => {
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const splitCampusCoach = { ...coachTeam, campusIds: ["hayward", "fremont"] };
    const context = await getPeopleDetailActionContext(splitCampusCoach, "admin");
    expect(context.counselorTeams.map(({ campusId }) => campusId).sort()).toEqual(["fremont", "hayward", "hayward"]);
  });

  it("excludes Counselor teams already supervised by the viewed Coach but retains other eligible teams", async () => {
    mocks.supervisionRows = [{ counselor_group: {
      id: "hayward-counselor", name: "Stale team name", group_type: "counselor_team", active: true,
      campus: { id: "hayward", name: "Hayward" },
      group_members: [
        { ended_at: null, member_position: 1, profile: { first_name: "Steve", last_name: "Rogers", email: "steve@example.test" } },
        { ended_at: null, member_position: 2, profile: { first_name: "Peggy", last_name: "Rogers", email: "peggy@example.test" } },
      ], invitations: [],
    } }];
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext({ ...coachTeam, campusId: "hayward", campus: "Hayward" }, "admin");

    expect(context.currentCounselorTeams.map(({ id, name }) => [id, name])).toEqual([["hayward-counselor", "Steve & Peggy Rogers"]]);
    expect(context.counselorTeams.map(({ id }) => id)).toEqual(["additional-hayward-counselor"]);
  });

  it("returns no Assign Counselor options when every same-campus Counselor is already assigned", async () => {
    const assignment = (id: string) => ({ counselor_group: {
      id, group_type: "counselor_team", active: true, campus: { id: "hayward", name: "Hayward" },
      group_members: [], invitations: [],
    } });
    mocks.supervisionRows = [assignment("hayward-counselor"), assignment("additional-hayward-counselor")];
    const { getPeopleDetailActionContext } = await import("./detail-action-queries");
    const context = await getPeopleDetailActionContext({ ...coachTeam, campusId: "hayward", campus: "Hayward" }, "admin");

    expect(context.counselorTeams).toEqual([]);
    expect(context.currentCounselorTeams.map(({ id }) => id).sort()).toEqual(["additional-hayward-counselor", "hayward-counselor"]);
  });
});
