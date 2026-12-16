import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261215150000_campus_lead_campus_oversight_read_contracts.sql", "utf8");

describe("Campus Lead oversight read migration", () => {
  it("authorizes both requested scopes through the database and active campus helper", () => {
    expect(migration).toContain("private.current_user_oversees_campus(target_campus_id)");
    expect(migration.match(/private\.current_user_oversees_campus\(target_campus_id\)/g)).toHaveLength(2);
    expect(migration).toContain("private.current_user_has_role(array['campus_lead', 'admin', 'super_admin']::public.app_role[])");
  });

  it("lists active teams and separates active members from pending invitations", () => {
    expect(migration).toContain("and team.active");
    expect(migration).toContain("membership.ended_at is null");
    expect(migration).toContain("invitation.status = 'pending'");
    expect(migration).toContain("active_members jsonb");
    expect(migration).toContain("pending_invitations jsonb");
    expect(migration).toContain("revoke all on function public.get_campus_lead_team_directory(uuid) from public, anon");
    expect(migration).toContain("count(distinct membership.profile_id)::integer as member_count");
    expect(migration).toContain("and team.active"); // retired teams are omitted from current directory/counts
    expect(migration).toContain("pending_invitations jsonb"); // accepted members and pending invitations are disjoint sources
  });

  it("returns summary-only case progression and excludes confidential response content", () => {
    expect(migration).toContain("where counseling_case.campus_id = target_campus_id");
    expect(migration).toContain("homework_completion jsonb");
    expect(migration).toContain("assessment_completion jsonb");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks|confidential_notes/i);
    expect(migration).toContain("other_outcome text");
  });

  it("keeps legacy staff assignment and existing management permissions untouched", () => {
    expect(migration).not.toMatch(/drop table|delete from public\.(campus_lead_coach_assignments|campus_lead_counselor_assignments)|update public\.(campus_lead_coach_assignments|campus_lead_counselor_assignments)/i);
    expect(migration).not.toMatch(/create or replace function public\.(assign_campus_lead|assign_counselor|assign_coach)/i);
    expect(migration).toContain("revoke all on function public.get_campus_lead_oversight_projection(uuid) from public, anon");
  });
});
