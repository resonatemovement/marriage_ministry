import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261215205216_campus_lead_oversight_reporting_parity.sql", "utf8");

describe("Campus Lead oversight reporting parity migration", () => {
  it("adds pre-Case onboarding using the Admin Dashboard's eligibility and stage predicates", () => {
    expect(migration).toContain("public.get_campus_lead_oversight_projection_v2(target_campus_id uuid)");
    expect(migration).toContain("couple.member_count = 2 and couple.completed_member_count < 2 and couple.case_id is null then 'onboarding'");
    expect(migration).toContain("couple.member_count < 2 and couple.couple_invitation_count = 2 and couple.case_id is null then 'onboarding'");
    expect(migration).toContain("couple.case_id is null and couple.member_count = 2 and couple.completed_member_count = 2 then 'awaiting_assignment'");
    expect(migration).toContain("count(distinct member.profile_id)");
    expect(migration).toContain("count(distinct invitation.id)");
    expect(migration).toContain("couple.campus_id = target_campus_id");
    expect(migration).toContain("and couple.active");
  });

  it("returns canonical active Session IDs and preserves database authorization and content restrictions", () => {
    expect(migration).toContain("current_session_id uuid");
    expect(migration).toContain("published_session.id is not null");
    expect(migration).toContain("private.current_user_oversees_campus(target_campus_id)");
    expect(migration).toContain("revoke all on function public.get_campus_lead_oversight_projection_v2(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_campus_lead_oversight_projection_v2(uuid) to authenticated");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("security definer");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks|confidential_notes/i);
    expect(migration).not.toMatch(/drop function|drop table|delete from public\./i);
  });
});
