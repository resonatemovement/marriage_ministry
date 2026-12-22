import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261217100000_campus_lead_couple_detail_read.sql", "utf8");

describe("Campus Lead Couple detail read contract", () => {
  it("defines a narrow stable read-only RPC with authenticated-only execution", () => {
    expect(migration).toContain("create or replace function public.get_campus_lead_couple_detail(target_couple_group_id uuid)");
    expect(migration).toContain("language plpgsql\nstable\nsecurity definer\nset search_path = ''");
    expect(migration).toContain("revoke all on function public.get_campus_lead_couple_detail(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_campus_lead_couple_detail(uuid) to authenticated");
    expect(migration).toContain("private.current_user_has_role(array['campus_lead']::public.app_role[])");
    expect(migration).toContain("private.current_user_oversees_campus(couple.campus_id)");
    expect(migration).toContain("couple.group_type = 'couple'::public.group_type");
    expect(migration).toContain("and couple.active");
  });

  it("returns partner readiness/contact, campus, timestamps, counselor identity, and aggregate progress only", () => {
    for (const field of ["campus_name", "group_updated_at", "partners", "counselor", "session_progress", "homework_completion", "assessment_completion", "photo_path", "account_status", "onboarding_completed_at", "email", "phone"]) {
      expect(migration).toContain(field);
    }
    expect(migration).toContain("assignment.assignment_type = 'counselor'::public.case_assignment_type");
    expect(migration).toContain("public.get_campus_lead_oversight_projection_v2(couple.campus_id)");
    expect(migration).not.toMatch(/homework_answers|assessment_answers|session_materials|confidential_notes/i);
    expect(migration).toContain("excludes confidential Case, Session, Homework, and Assessment content");
  });
});
