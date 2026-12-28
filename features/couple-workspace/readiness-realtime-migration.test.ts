import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261229110000_couple_workspace_readiness_realtime.sql", "utf8");

describe("Couple readiness Realtime migration", () => {
  it("publishes only the existing RLS-protected assessment rows needed for readiness invalidation", () => {
    expect(migration).toContain("assessment_case_schedules");
    expect(migration).toContain("assessment_participant_assignments");
    expect(migration).toContain("assessment_attempts");
    expect(migration).toContain("pg_publication_tables");
    expect(migration).toContain("alter publication supabase_realtime add table public.%I");
    expect(migration).not.toMatch(/create policy|drop policy|grant\s|revoke\s|alter table/i);
  });
});
