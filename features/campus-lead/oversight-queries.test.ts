import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), photos: vi.fn(), assignments: [{ campus_id: "campus-a", campuses: { active: true } }] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: async () => ({ effectiveIdentity: { id: "lead-a", accountStage: "active", roles: ["campus_lead"] } }) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc, from: (table: string) => {
  const query: Record<string, unknown> = {};
  query.select = () => query;
  query.eq = () => query;
  query.is = async () => ({ data: table === "campuses" ? { name: "Oakland" } : mocks.assignments, error: null });
  query.maybeSingle = async () => ({ data: { name: "Oakland" }, error: null });
  query.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve({ data: mocks.assignments, error: null }).then(resolve, reject);
  return query;
} }) }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: mocks.photos }));

import { campusOversightPeopleRecords, campusOversightProgression, campusTeamPeopleRecords, getCampusLeadOversightProjection, getCampusLeadTeamDirectory, getCurrentCampusLeadOversight } from "./oversight-queries";

beforeEach(() => { mocks.rpc.mockReset(); mocks.photos.mockReset().mockResolvedValue("https://photo.test/avatar"); });

describe("Campus Lead campus-scoped read contracts", () => {
  it("resolves Assigned To from registered Campus Lead members instead of a stale group name", () => {
    const record = campusOversightPeopleRecords([{
      couple_group_id: "couple-anthony", couple_name: "Anthony Stevens & Jennifer McIntosh", counseling_case_id: "case-1",
      campus_id: "campus-a", case_status: "matched", ministry_stage: "counseling", other_outcome: null,
      assigned_teams: [{ assignment_type: "counselor", team_name: "Pending Campus Lead invitation", members: [
        { first_name: "Berry", last_name: "Alan", email: "berry@example.test" },
        { first_name: "Iris", last_name: "West", email: "iris@example.test" },
      ] }], session_progress: "Initial Meeting", current_session_id: null, current_session_is_published: false,
      meeting_status: null, meeting_starts_at: null, homework_completion: { assigned: false, submitted: 0, participants: 0 },
      assessment_completion: { assigned: 0, submitted: 0 },
    }], "couples", "");
    expect(record[0]?.assignedTo).toBe("Berry Alan & Iris West");
  });
  it("limits availability-filtered shared directories to eligible active teams while retaining pending invite rows", () => {
    const team = (teamId: string) => ({ team_id: teamId, team_type: "coach_team" as const, campus_id: "campus-a", team_name: teamId, active_member_count: 0, active_members: [], pending_invitations: [{ invitation_id: `invite-${teamId}`, first_name: "Pending", last_name: "Coach", email: `${teamId}@example.test`, status: "pending" as const }] });
    const eligible = campusTeamPeopleRecords([team("eligible"), team("assigned")], "coaches", "", new Set(["eligible"]));
    expect(eligible.map(({ id }) => id)).toEqual(["eligible"]);
    expect(eligible[0]?.campusStaffMembers?.[0]?.accountStatus).toBe("invitation pending");
  });

  it("uses the database-authorized directory RPC and keeps pending invitations separate from active members", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ team_id: "team-a", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 1, active_members: [{ profile_id: "p1", first_name: "Casey", last_name: "Coach", email: "casey@example.test", phone: null, photo_path: "profiles/p1/avatar.webp", account_status: "active", onboarding_completed_at: "2026-01-01" }], pending_invitations: [{ invitation_id: "invite-1", first_name: "Jordan", last_name: "Coach", email: "jordan@example.test", status: "pending" }] }], error: null }).mockResolvedValueOnce({ data: [{ team_id: "team-a", updated_at: "2026-12-01T00:00:00Z" }], error: null });
    const teams = await getCampusLeadTeamDirectory("campus-a");
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "get_campus_lead_team_directory", { target_campus_id: "campus-a" });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "get_campus_lead_team_updated_at", { target_campus_id: "campus-a" });
    expect(teams[0]?.updated_at).toBe("2026-12-01T00:00:00Z");
    expect(teams[0]?.campus_name).toBe("Oakland");
    expect(teams[0]?.active_member_count).toBe(1);
    expect(teams[0]?.active_members).toHaveLength(1);
    expect(teams[0]?.pending_invitations).toHaveLength(1);
    expect(teams[0]?.active_members[0]?.photo_url).toBe("https://photo.test/avatar");
  });

  it("surfaces database denial and uses the dedicated oversight projection", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Not authorized" } });
    await expect(getCampusLeadTeamDirectory("campus-b")).rejects.toThrow("Campus staff directory is unavailable");
    mocks.rpc.mockResolvedValueOnce({ data: [{ counseling_case_id: "case-a", couple_group_id: "couple-a", couple_name: "Alex & Sam", case_status: "active", ministry_stage: "counseling", other_outcome: null, assigned_teams: [{ assignment_type: "counselor" }], session_progress: "Session 1 of 6", current_session_id: "session-a", current_session_is_published: true, meeting_status: "scheduled", meeting_starts_at: "2026-12-20T10:00:00Z", homework_completion: { assigned: true, submitted: 1, participants: 2 }, assessment_completion: { assigned: 2, submitted: 1 } }], error: null });
    const rows = await getCampusLeadOversightProjection("campus-a");
    expect(mocks.rpc).toHaveBeenLastCalledWith("get_campus_lead_oversight_projection_v2", { target_campus_id: "campus-a" });
    expect(rows[0]?.couple_name).toBe("Alex & Sam");
    expect(rows[0]?.current_session_id).toBe("session-a");
  });

  it("fails closed when a Campus Lead requests an unassigned campus", async () => {
    const scope = await getCurrentCampusLeadOversight("campus-b");
    expect(scope.campusIds).toEqual(["campus-a"]);
    expect(scope.rows).toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("attaches the active authorized campus target to each returned Couple row", async () => {
    mocks.rpc.mockImplementation((name: string) => Promise.resolve(name === "get_campus_lead_team_directory" ? { data: [], error: null } : name === "get_campus_lead_team_updated_at" ? { data: [], error: null } : { data: [{ couple_group_id: "couple-a", couple_name: "Alex & Sam" }], error: null }));
    const scope = await getCurrentCampusLeadOversight();
    expect(scope.rows[0]).toMatchObject({ couple_group_id: "couple-a", campus_id: "campus-a" });
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_oversight_projection_v2", { target_campus_id: "campus-a" });
  });

  it("counts a split-campus Couple once while displaying both campuses", async () => {
    mocks.assignments = ["campus-a", "campus-b"].map((campus_id) => ({ campus_id, campuses: { active: true } }));
    mocks.rpc.mockImplementation((name: string) => Promise.resolve(name === "get_campus_lead_oversight_projection_v2"
      ? { data: [{ couple_group_id: "couple-a", couple_name: "Alex & Sam", assigned_teams: [], case_status: "requested", ministry_stage: "awaiting_assignment", session_progress: "Initial Meeting" }], error: null }
      : name === "get_authorized_couple_campuses"
        ? { data: [{ couple_group_id: "couple-a", campus_id: "campus-a", campus_name: "Fremont" }, { couple_group_id: "couple-a", campus_id: "campus-b", campus_name: "Hayward" }], error: null }
        : { data: [], error: null }));
    const scope = await getCurrentCampusLeadOversight();
    expect(scope.rows).toHaveLength(1);
    const directoryRows = campusOversightPeopleRecords(scope.rows, "couples", "");
    expect(directoryRows).toHaveLength(1);
    expect(directoryRows[0]?.id).toBe(scope.rows[0]?.couple_group_id);
    expect(scope.rows[0]?.campus_ids).toEqual(["campus-a", "campus-b"]);
    expect(directoryRows[0]).toMatchObject({ campus: "Fremont · Hayward", campusIds: ["campus-a", "campus-b"] });
    mocks.assignments = [{ campus_id: "campus-a", campuses: { active: true } }];
  });

  it("uses the shared affiliation-scoped Intake count in Campus Lead progression", () => {
    const couple = {
      couple_group_id: "split-couple", couple_name: "Alex & Sam", counseling_case_id: "case-a", case_status: "matched",
      ministry_stage: "awaiting_assignment", other_outcome: null, assigned_teams: [], session_progress: "Initial Meeting",
      current_session_id: null, current_session_is_published: false, meeting_status: null, meeting_starts_at: null,
      homework_completion: { assigned: false, submitted: 0, participants: 0 }, assessment_completion: { assigned: 0, submitted: 0 },
      campus_ids: ["campus-a", "campus-b"], campus_names: ["Fremont", "Hayward"],
    };
    const aggregate = { stages: [
      { id: "intake", label: "Intake", valueLabel: "Intake Requests", count: 99, href: "/intake-requests?view=open" },
      { id: "awaiting_assignment", label: "Awaiting Assignment", valueLabel: "Couples", count: 100, href: "/people?filter=couples" },
    ], sessions: [], intakeReferralCount: 0, unclassifiedCount: 0 };
    const progression = campusOversightProgression([couple, couple], aggregate, 7);
    expect(progression.stages.find(({ id }) => id === "intake")?.count).toBe(7);
    expect(progression.stages.find(({ id }) => id === "awaiting_assignment")?.count).toBe(1);
    expect(campusOversightProgression([couple], null, 0).stages.find(({ id }) => id === "intake")?.count).toBe(0);
  });
});
