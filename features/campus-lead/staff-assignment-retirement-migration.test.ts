import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261216162050_campus_lead_staff_assignment_retirement.sql", "utf8");

describe("Campus Lead staff assignment retirement migration", () => {
  it("ends active links as history and blocks new or rewritten links", () => {
    expect(migration).toContain("update public.campus_lead_coach_assignments");
    expect(migration).toContain("update public.campus_lead_counselor_assignments");
    expect(migration).toContain("set ended_at = coalesce(ended_at, clock_timestamp())");
    expect(migration).toContain("create trigger prevent_retired_campus_lead_staff_assignment_write");
    expect(migration).toContain("Manual Campus Lead staff assignments are retired");
    expect(migration).toContain("Retired Campus Lead staff assignment history cannot be deleted");
    expect(migration).toContain("Retired Campus Lead staff assignment history is immutable");
    expect(migration).not.toMatch(/drop table|delete from public\.(campus_lead_coach_assignments|campus_lead_counselor_assignments)/i);
  });

  it("revokes obsolete assignment RPCs without changing Campus Lead team uniqueness", () => {
    for (const rpc of ["assign_campus_lead_coach", "unassign_campus_lead_coach", "assign_campus_lead_counselor", "unassign_campus_lead_counselor"]) {
      expect(migration).toContain(`revoke all on function public.${rpc}(uuid, uuid)`);
    }
    expect(migration).not.toMatch(/unique[^;]*(campus_id|campus_lead_team)/i);
    expect(migration).toContain("private.current_user_oversees_campus(assignment.campus_id)");
  });

  it("preserves historical assignment dependencies in retirement and cleanup safeguards", () => {
    expect(migration).toContain("Team has retained ministry history");
    expect(migration).toContain("verifier_cleanup_blocker:campus_lead_staff_assignment_history");
    expect(migration).toContain("select 1 from public.campus_lead_coach_assignments\n    where campus_lead_group_id = any(group_ids)");
    expect(migration).toContain("select 1 from public.campus_lead_counselor_assignments\n    where campus_lead_group_id = any(group_ids)");
  });

  it("retains safe campus oversight projections and unrelated permissions", () => {
    expect(migration).toContain("create or replace function public.get_counseling_oversight_progress");
    expect(migration).toContain("create or replace function public.get_counseling_oversight_couple_identity");
    expect(migration).toContain("create or replace function public.get_oversight_counselor_teams");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks|confidential_notes/i);
    expect(migration).toContain("grant execute on function public.get_counseling_oversight_progress(uuid) to authenticated");
    expect(migration).toContain("grant execute on function public.retire_counselor_team(uuid) to authenticated");
  });
});
