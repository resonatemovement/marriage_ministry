import { describe, expect, it, vi } from "vitest";
import { getPeopleRecords } from "./queries";
import { directoryLeadNames, getDirectoryCampusLeads } from "./team-display-name-queries";
import { campusOversightPeopleRecords, campusTeamPeopleRecords, getCampusDirectoryAssignments, type TeamDirectoryRow } from "@/features/campus-lead/oversight-queries";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/storage/profile-photo", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({}));
vi.mock("./couple-campuses", () => ({ getAuthorizedCoupleCampuses: async () => new Map(), coupleCampusLabel: () => "" }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({
  auth: { getClaims: async () => ({ data: { claims: { sub: "admin" } } }) },
  from: (table: string) => {
    let data = tables[table] ?? [];
    const query = {
      select: () => query, is: () => query, in: () => query,
      eq: (key: string, value: string) => { data = data.filter((row) => row[key] === value); return query; },
      then: (resolve: (result: unknown) => void) => resolve({ data, error: null }),
    };
    return query;
  },
}) }));

function staff(id: string, group_type: TeamDirectoryRow["team_type"] | "campus_lead_team", names: string[], pending = false) {
  const people = names.map((name, index) => {
    const [first_name, last_name] = name.split(" ");
    return { first_name, last_name, member_position: index + 1, email: first_name + "@example.test", id: first_name,
      status: "active", profile_roles: [{ role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "h", ended_at: null }] };
  });
  return { id, group_type, active: true, campus_id: "h", campus: { active: true },
    group_members: people.slice(0, pending ? 1 : 2).map((profile) => ({ profile, member_position: profile.member_position, ended_at: null })),
    invitations: pending ? [{ ...people[1], status: "pending" }] : [] };
}
const lead = staff("lead", "campus_lead_team", ["Berry Alan", "Iris West"]);
const coach = staff("coach", "coach_team", ["Adam West", "Lynda Carter"], true);
const counselor = staff("staff", "counselor_team", ["Steve Rogers", "Peggy Rogers"]);
const targets = [lead, coach, counselor];
const tables: Record<string, Record<string, unknown>[]> = {
  groups: [...targets, { id: "empty", group_type: "coach_team", active: true, name: "Pending Coach Invitation", group_members: [], invitations: [] }, ...targets.map(({ id }) => ({ id: "pair-" + id, group_type: "couple", active: true })), { id: "pair-empty", group_type: "couple", active: true }],
  supervision_assignments: [{ coach_group_id: coach.id, counselor_group_id: counselor.id }],
  counseling_cases: [...targets.map(({ id, group_type }) => ({ id, couple_group_id: "pair-" + id, case_assignments: [
    { assignment_type: "coach", ended_at: null, assigned_group: lead },
    { assignment_type: "counselor", ended_at: "past", assigned_group: coach },
    { assignment_type: "counselor", ended_at: null, assigned_group: { id, group_type, name: "Pending Invitation" } },
  ] })), { id: "case-empty", couple_group_id: "pair-empty", case_assignments: [{ assignment_type: "counselor", ended_at: null, assigned_group: { id: "empty", group_type: "coach_team", name: "Pending Coach Invitation" } }] }],
};

describe("directory Assigned To", () => {
  it("resolves the same active relationships from Admin and campus projections", async () => {
    const admin = await getPeopleRecords("all", "");
    const teams = [coach, counselor].map((team) => ({
      team_id: team.id, team_type: team.group_type, campus_id: "h", team_name: "stale",
      active_members: team.group_members.map(({ profile }) => ({ ...profile, profile_id: profile.id })),
      pending_invitations: team.invitations,
    })) as unknown as TeamDirectoryRow[];
    const { names, staff } = await getCampusDirectoryAssignments(teams, ["coach", "missing"]);
    const rows = targets.map(({ id }) => ({ couple_group_id: "pair-" + id, couple_name: id, assigned_teams: [
      { assignment_type: "coach", team_id: "other", team_name: "Wrong" }, { assignment_type: "counselor", team_id: id },
    ] })) as unknown as Parameters<typeof campusOversightPeopleRecords>[0];
    const campus = [
      ...campusOversightPeopleRecords(rows, "couples", "", undefined, undefined, undefined, undefined, names),
      ...(["coaches", "counselors"] as const).flatMap((role) => campusTeamPeopleRecords(teams, role, "", undefined, undefined, staff)),
    ];
    for (const records of [admin.records, campus]) {
      expect(Object.fromEntries(records.map((row) => [row.id, row.assignedTo]))).toMatchObject({
        coach: "Berry Alan & Iris West", staff: "Adam West & Lynda Carter",
        "pair-lead": "Berry Alan & Iris West", "pair-coach": "Adam West & Lynda Carter", "pair-staff": "Steve & Peggy Rogers",
      });
    }
    expect(admin.records.find((row) => row.id === "lead")?.assignedTo).toBeNull();
    expect(admin.records.find((row) => row.id === "pair-coach")?.assignedTo).not.toBe("Pending Coach Invitation");
    expect(admin.records.find((row) => row.id === "pair-empty")?.assignedTo).toBeNull();
    expect(names.get("coach")).toBe("Adam West & Lynda Carter");
  });

  it("deduplicates by team across campuses and retains distinct Leads", async () => {
    const leads = await getDirectoryCampusLeads(["h", "h"]);
    expect(directoryLeadNames(leads, ["h", "h"])).toBe("Berry Alan & Iris West");
    expect(directoryLeadNames(leads, ["other"])).toBeNull();
    leads.set("other", new Map([["lead", "Berry Alan & Iris West"], ["second", "Other Lead"]]));
    expect(directoryLeadNames(leads, ["h", "other", "h"])).toBe("Berry Alan & Iris West, Other Lead");
  });

  it("does not display a stale pending fallback when the authorized assigned-team projection is unavailable", () => {
    const records = campusOversightPeopleRecords([{
      couple_group_id: "couple",
      couple_name: "A Couple",
      assigned_teams: [{ assignment_type: "coach", team_id: "ignored" }, { assignment_type: "counselor", team_id: "unavailable" }],
      case_status: "active",
      ministry_stage: "counseling",
      other_outcome: null,
      session_progress: "Session 1",
      current_session_id: null,
      current_session_is_published: false,
      meeting_status: null,
      meeting_starts_at: null,
      homework_completion: { assigned: false, submitted: 0, participants: 0 },
      assessment_completion: { assigned: 0, submitted: 0 },
    }] as unknown as Parameters<typeof campusOversightPeopleRecords>[0], "couples", "");
    expect(records[0]?.assignedTo).toBeNull();
  });
});
