import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261217140000_scope_campus_lead_couple_assignment.sql"), "utf8");

describe("Campus Lead Couple assignment database boundary", () => {
  it("checks campus, readiness, and target eligibility before preserving assignment history", () => {
    expect(migration).toContain("private.current_user_oversees_campus(target_campus)");
    expect(migration).toContain("couple.campus_id = counseling_case.campus_id");
    expect(migration).toContain("team.campus_id = target_campus and team.active");
    expect(migration).toContain("target_group_id <> own_team_id");
    expect(migration).toContain("count(distinct profile.id) = 2");
    expect(migration).toContain("invitation.status = 'pending'");
    expect(migration).toContain("assignment_type in ('counselor', 'campus_lead') and ended_at is null");
    expect(migration).toContain("insert into public.audit_events");
    expect(migration).not.toContain("campus_lead_coach_assignments");
    expect(migration).not.toContain("campus_lead_counselor_assignments");
  });
});
