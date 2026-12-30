import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261229232000_homework_reopen_assigned_team_authorization.sql", "utf8");

describe("Homework reopen authorization migration", () => {
  it("keeps reopening limited to active direct Counselor-of-record team members", () => {
    expect(migration).toContain("assignment.assignment_type = 'counselor'");
    expect(migration).toContain("assignment.ended_at is null");
    expect(migration).toContain("team_membership.ended_at is null");
    expect(migration).toContain("assigned_team.active");
    expect(migration).toContain("private.current_user_has_role(array['campus_lead']::public.app_role[])");
    expect(migration).toContain("private.current_user_has_role(array['coach']::public.app_role[])");
    expect(migration).toContain("private.current_user_has_role(array['counselor']::public.app_role[])");
    expect(migration).toContain("private.current_user_has_role(array['admin', 'super_admin']::public.app_role[])");
  });

  it("denies Couple and active View As identities without changing the existing public RPCs", () => {
    expect(migration).toContain("view_session.status = 'active'");
    expect(migration).toContain("view_session.actor_auth_session_id::text = nullif((select auth.jwt() ->> 'session_id'), '')");
    expect(migration).toContain("couple_membership.ended_at is null");
    expect(migration).not.toContain("create or replace function public.reopen_participant_homework");
    expect(migration).not.toContain("create or replace function public.get_homework_reopen_eligibility");
    expect(migration).toContain("revoke all on function private.current_user_can_reopen_homework_case(uuid) from public, anon, authenticated");
  });
});
