import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261215170000_include_direct_campus_lead_assignments.sql", "utf8");

describe("Campus Lead direct assignment projection migration", () => {
  it("includes direct profile assignments with approved staff fields", () => {
    expect(migration).toContain("left join public.profiles assigned_profile on assigned_profile.id = assignment.assigned_profile_id");
    expect(migration).toContain("'profile_id', assigned_profile.id");
    expect(migration).toContain("'onboarding_completed_at', assigned_profile.onboarding_completed_at");
    expect(migration).toContain("private.current_user_oversees_campus(target_campus_id)");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks/i);
  });
});
