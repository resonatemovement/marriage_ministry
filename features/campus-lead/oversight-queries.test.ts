import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), photos: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: mocks.photos }));

import { campusTeamPeopleRecords, getCampusLeadOversightProjection, getCampusLeadTeamDirectory } from "./oversight-queries";

beforeEach(() => { mocks.rpc.mockReset(); mocks.photos.mockReset().mockResolvedValue("https://photo.test/avatar"); });

describe("Campus Lead campus-scoped read contracts", () => {
  it("limits availability-filtered shared directories to eligible active teams while retaining pending invite rows", () => {
    const team = (teamId: string) => ({ team_id: teamId, team_type: "coach_team" as const, campus_id: "campus-a", team_name: teamId, active_member_count: 0, active_members: [], pending_invitations: [{ invitation_id: `invite-${teamId}`, first_name: "Pending", last_name: "Coach", email: `${teamId}@example.test`, status: "pending" as const }] });
    const eligible = campusTeamPeopleRecords([team("eligible"), team("assigned")], "coaches", "", new Set(["eligible"]));
    expect(eligible.map(({ id }) => id)).toEqual(["eligible"]);
    expect(eligible[0]?.campusStaffMembers?.[0]?.accountStatus).toBe("invitation pending");
  });

  it("uses the database-authorized directory RPC and keeps pending invitations separate from active members", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ team_id: "team-a", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 1, active_members: [{ profile_id: "p1", first_name: "Casey", last_name: "Coach", email: "casey@example.test", phone: null, photo_path: "profiles/p1/avatar.webp", account_status: "active", onboarding_completed_at: "2026-01-01" }], pending_invitations: [{ invitation_id: "invite-1", first_name: "Jordan", last_name: "Coach", email: "jordan@example.test", status: "pending" }] }], error: null });
    const teams = await getCampusLeadTeamDirectory("campus-a");
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_team_directory", { target_campus_id: "campus-a" });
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
});
