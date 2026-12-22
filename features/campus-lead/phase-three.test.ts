import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: () => null }));
vi.mock("server-only", () => ({}));

import { CampusTeamCountTiles } from "./campus-team-count-tiles";
import { campusOversightPeopleRecords, campusOversightProgression, campusTeamPeopleRecords, type CampusOversightRow, type TeamDirectoryRow } from "./oversight-queries";

const projection = (overrides: Partial<CampusOversightRow> = {}): CampusOversightRow => ({
  counseling_case_id: "case-1", couple_group_id: "couple-1", couple_name: "Alex & Sam", case_status: "active",
  ministry_stage: "counseling", other_outcome: null, assigned_teams: [{ assignment_type: "counselor" }], session_progress: "Session 1 of 6", current_session_id: "session-1", current_session_is_published: true,
  meeting_status: "scheduled", meeting_starts_at: "2026-12-20T10:00:00Z",
  homework_completion: { assigned: true, submitted: 1, participants: 2 }, assessment_completion: { assigned: 2, submitted: 1 }, ...overrides,
});

describe("Campus Lead Phase 3 directory and drill-down contracts", () => {
  it("uses Admin operational readiness labels for pending, partial, and ready teams within campus scope", () => {
    const pending = { team_id: "pending", team_type: "coach_team" as const, campus_id: "campus-a", team_name: "pending", active_member_count: 0, active_members: [], pending_invitations: [{ invitation_id: "i1", first_name: "Ari", last_name: "Lee", email: "ari@example.test", status: "pending" as const }] };
    const partial = { ...pending, team_id: "partial", active_member_count: 1, active_members: [{ profile_id: "p1", first_name: "Ari", last_name: "Lee", email: "ari@example.test", phone: "555", photo_path: "photo", account_status: "active", onboarding_completed_at: null }] };
    const ready = { ...partial, team_id: "ready", active_member_count: 2, active_members: [...partial.active_members, { ...partial.active_members[0], profile_id: "p2", first_name: "Sam", email: "sam@example.test" }], pending_invitations: [] };
    const records = campusTeamPeopleRecords([pending, partial, ready, { ...ready, team_id: "outside", campus_id: "campus-b" }], "coaches", "", undefined, new Map([["campus-a", "Fremont"], ["campus-b", "Oakland"]]));
    expect(Object.fromEntries(records.map(({ id, status }) => [id, status]))).toEqual({
      ready: "Available for Assignment",
      outside: "Available for Assignment",
      pending: "Waiting on Second Member",
      partial: "Waiting on Second Member",
    });
    expect(records.find(({ id }) => id === "pending")?.campus).toBe("Fremont");
    expect(records.find(({ id }) => id === "pending")?.campusStaffMembers).toHaveLength(1);
  });
  it("derives stage and session counts from the same rows used by drill-down filters", () => {
    const rows = [projection(), projection({ counseling_case_id: "case-2", couple_group_id: "couple-2", couple_name: "Jamie & Taylor", session_progress: "A renamed display label" }), projection({ counseling_case_id: "case-3", couple_group_id: "couple-3", ministry_stage: "referred", case_status: "referred", current_session_id: null, current_session_is_published: false, session_progress: "Initial Meeting", other_outcome: "Referred elsewhere" }), projection({ counseling_case_id: null, couple_group_id: "couple-4", couple_name: "Pending Couple", case_status: null, ministry_stage: "onboarding", assigned_teams: [], current_session_id: null, current_session_is_published: false })];
    const progression = campusOversightProgression(rows, { stages: [{ id: "counseling", label: "Counseling", valueLabel: "Couples", count: 0, href: null }, { id: "onboarding", label: "Onboarding", valueLabel: "Couples", count: 0, href: null }, { id: "referred", label: "Referred", valueLabel: "Couples", count: 0, href: null }], intakeReferralCount: 0, unclassifiedCount: 0, sessions: [{ id: "session-1", number: 1, title: "Canonical Session One", count: 999, href: null }] });
    const counseling = progression.stages.find(({ id }) => id === "counseling");
    const session = progression.sessions.find(({ id }) => id === "session-1");
    expect(counseling?.count).toBe(campusOversightPeopleRecords(rows, "couples", "", "counseling").length);
    expect(session?.count).toBe(campusOversightPeopleRecords(rows, "couples", "", undefined, "session-1").length);
    expect(counseling?.href).toBe("/people?filter=couples&campusStage=counseling");
    expect(session?.href).toBe("/people?filter=couples&campusSession=session-1");
    expect(session?.title).toBe("Canonical Session One");
    expect(session?.count).toBe(2);
    const onboarding = progression.stages.find(({ id }) => id === "onboarding");
    expect(onboarding?.count).toBe(campusOversightPeopleRecords(rows, "couples", "", "onboarding").length);
    expect(onboarding?.count).toBe(1);
    expect(progression.stages.find(({ id }) => id === "referred")?.count).toBe(1);
    expect(progression.intakeReferralCount).toBe(0);
  });

  it("matches Dashboard Couple metric predicates in Campus Lead drill-downs", () => {
    const rows = [
      projection({ couple_group_id: "unassigned-active", case_status: "active", assigned_teams: [] }),
      projection({ couple_group_id: "assigned-active", case_status: "active" }),
      projection({ couple_group_id: "completed", case_status: "finished", ministry_stage: "completed" }),
      projection({ couple_group_id: "unassigned-without-case", counseling_case_id: null, case_status: null, ministry_stage: "awaiting_assignment", assigned_teams: [] }),
    ];
    expect(campusOversightPeopleRecords(rows, "couples", "", undefined, undefined, "unassigned").map(({ id }) => id)).toEqual(["unassigned-active", "unassigned-without-case"]);
    expect(campusOversightPeopleRecords(rows, "couples", "", undefined, undefined, "active").map(({ id }) => id)).toEqual(["unassigned-active", "assigned-active"]);
    expect(campusOversightPeopleRecords(rows, "couples", "", undefined, undefined, "finished").map(({ id }) => id)).toEqual(["completed"]);
  });

  it("uses the campus attached to the authorized projection target for Couple campus labels", () => {
    const row = projection({ campus_id: "campus-known" });
    const records = campusOversightPeopleRecords([row], "couples", "", undefined, undefined, undefined, new Map([["campus-known", "Authoritative Campus"]]));
    expect(records[0]).toMatchObject({ campusId: "campus-known", campus: "Authoritative Campus" });
  });

  it("renders full clickable team tiles at zero and deduplicates team IDs", () => {
    const teams: TeamDirectoryRow[] = [
      { team_id: "coach-1", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 0, active_members: [], pending_invitations: [] },
      { team_id: "coach-1", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 0, active_members: [], pending_invitations: [] },
    ];
    const markup = renderToStaticMarkup(createElement(CampusTeamCountTiles, { teams, coupleCount: 0 }));
    expect(markup).toContain('href="/people?filter=coaches&amp;campusId="');
    expect(markup).toContain('aria-label="View Coach Teams: 1"');
    expect(markup).toContain('href="/people?filter=counselors&amp;campusId="');
    expect(markup).toContain('aria-label="View Counselor Teams: 0"');
    expect(markup).toContain('aria-label="View Couples: 0"');
  });
});
