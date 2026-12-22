import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { mergeCampusLeadTeamDirectoryDetail } from "./detail-queries";
import type { GroupPeopleDetail } from "./detail-model";
type AuthorizedDirectoryTeam = Parameters<typeof mergeCampusLeadTeamDirectoryDetail>[2][number];

const baseDetail = (overrides: Partial<GroupPeopleDetail> = {}): GroupPeopleDetail => ({
  kind: "group", id: "team-a", type: "coaches", name: "Stale Team Name", campusId: "campus-a", campus: "Fremont", updatedAt: "2026-12-01",
  members: [], counselingStatus: null, activeAssignmentCount: 0, assignmentSummary: "No active assignments", coachAssignment: null,
  counselorAssignment: null, campusLeadAssignment: null, supervisionSummary: "No Counselors Assigned", operationalStatuses: [], assignedCouples: [],
  ...overrides,
});

const team = (members: AuthorizedDirectoryTeam["active_members"], invitations: AuthorizedDirectoryTeam["pending_invitations"]): AuthorizedDirectoryTeam => ({
  team_id: "team-a", team_type: "coach_team", campus_id: "campus-a", campus_name: "Fremont", team_name: "Stale Team Name", updated_at: "2026-12-01", active_member_count: members.length,
  active_members: members, pending_invitations: invitations,
});
const activeMember = (id: string, first_name: string, last_name: string) => ({
  profile_id: id, first_name, last_name, email: `${first_name.toLowerCase()}@example.test`, phone: "555-0100", photo_path: null,
  photo_url: null, account_status: "active", onboarding_completed_at: "2026-12-01",
});
const pendingInvite = { invitation_id: "invite-1", first_name: "Lynda", last_name: "Carter", email: "lynda@example.test", status: "pending" as const };

describe("Campus Lead team detail directory parity", () => {
  it("renders pending invitation name, email, status, and Admin team name alongside the active member", () => {
    const result = mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [team([activeMember("adam", "Adam", "West")], [pendingInvite])]);
    expect(result?.name).toBe("Adam West & Lynda Carter");
    expect(result?.members.map(({ name }) => name)).toEqual(["Adam West", "Lynda Carter"]);
    expect(result?.members[1]).toMatchObject({ pending: true, email: "lynda@example.test", invitationId: "invite-1", resendEligible: false });
    expect(result?.members[1]?.deliveryStatus).toBeUndefined();
    expect(result?.operationalStatuses.map(({ label }) => label)).toContain("Waiting on Second Member");
  });

  it("uses authorized delivery history to distinguish sent and failed pending invitations", () => {
    const secondInvite = { ...pendingInvite, invitation_id: "invite-2", first_name: "Morgan", last_name: "Lee", email: "morgan@example.test" };
    const result = mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [team([], [pendingInvite, secondInvite])], [
      { ...pendingInvite, last_delivery_succeeded_at: "2026-12-17T18:00:00Z", delivery_error_category: null },
      { ...secondInvite, last_delivery_succeeded_at: null, delivery_error_category: "provider_unavailable" },
    ]);
    expect(result?.members.map(({ deliveryStatus }) => deliveryStatus)).toEqual(["Sent", "Delivery Failed"]);
  });

  it("orders and labels a team with two pending invitations like Admin", () => {
    const secondInvite = { ...pendingInvite, invitation_id: "invite-2", first_name: "Adam", last_name: "West", email: "adam@example.test" };
    const result = mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [team([], [{ ...secondInvite, member_position: 1 }, { ...pendingInvite, member_position: 2 }])]);
    expect(result?.name).toBe("Adam West & Lynda Carter");
    expect(result?.members.map(({ email }) => email)).toEqual(["adam@example.test", "lynda@example.test"]);
    expect(result?.operationalStatuses.map(({ label }) => label)).toContain("Invitations Pending");
  });

  it("keeps the registered member card and Admin setup warning for a partially registered team", () => {
    const member = { ...activeMember("adam", "Adam", "West"), account_status: "password_required", onboarding_completed_at: null };
    const result = mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [team([member], [pendingInvite])]);
    expect(result?.name).toBe("Adam West & Lynda Carter");
    expect(result?.members.map(({ name }) => name)).toEqual(["Adam West", "Lynda Carter"]);
    expect(result?.operationalStatuses.map(({ label }) => label)).toEqual(["Waiting on Second Member", "No Counselors Assigned", "Available for Assignment"]);
  });

  it("uses the same derived team name, member order, and readiness for a fully registered team", () => {
    const result = mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [team([activeMember("adam", "Adam", "West"), activeMember("lynda", "Lynda", "Carter")], [])]);
    expect(result?.name).toBe("Adam West & Lynda Carter");
    expect(result?.members.map(({ name }) => name)).toEqual(["Adam West", "Lynda Carter"]);
    expect(result?.operationalStatuses.map(({ label }) => label)).toEqual(["No Counselors Assigned", "Available for Assignment"]);
  });

  it("fails closed when the authorized directory has no same-campus team match", () => {
    expect(mergeCampusLeadTeamDirectoryDetail("team-a", baseDetail(), [{ ...team([activeMember("adam", "Adam", "West")], []), campus_id: "campus-b" }])).toBeNull();
  });
});
