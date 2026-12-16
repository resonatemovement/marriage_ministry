import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261215163000_fix_campus_lead_homework_summary.sql", "utf8");

describe("Campus Lead Homework summary migration", () => {
  it("reports assignment from the pinned revision without exposing participant content", () => {
    expect(migration).toContain("'assigned', current_session.homework_assignment_revision_id is not null");
    expect(migration).toContain("progress.status in ('submitted', 'reviewed')");
    expect(migration).not.toMatch(/homework_answers|assessment_results|case_session_material_blocks/i);
  });
});
