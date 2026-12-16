import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261215160000_fix_campus_lead_oversight_projection.sql", "utf8");

describe("Campus Lead oversight projection corrective migration", () => {
  it("selects only the active-session fields needed by the read-only projection", () => {
    expect(migration).toContain("session.actual_sequence, session.homework_assignment_revision_id");
    expect(migration).toContain("and session.status = 'active'");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks/i);
  });
});
