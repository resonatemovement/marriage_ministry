import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261219130000_require_shared_campus_for_supervision.sql", "utf8");
const verifier = readFileSync("supabase/tests/supervision-campus-scope.runtime.sql", "utf8");

describe("Coach/Counselor supervision campus migration", () => {
  it("rejects missing and non-overlapping campuses inside the authorized assignment RPC", () => {
    expect(migration).toContain("private.current_user_has_role(");
    expect(migration).toMatch(/select campus_id into counselor_campus_id[\s\S]*?group_type = 'counselor_team'[\s\S]*?for update/i);
    expect(migration).toMatch(/select campus_id into coach_campus_id[\s\S]*?group_type = 'coach_team'[\s\S]*?for update/i);
    expect(migration).toMatch(/counselor_campus_id is null or coach_campus_id is null or counselor_campus_id <> coach_campus_id/i);
  });

  it("preserves history and the existing authenticated-only RPC grant", () => {
    expect(migration).toContain("set ended_at = now()");
    expect(migration).toContain("insert into public.supervision_assignments");
    expect(migration).toContain("insert into public.audit_events");
    expect(migration).toMatch(/revoke execute on function public\.assign_counselor_coach_supervision\(uuid, uuid\)\s+from public, anon/i);
    expect(migration).toMatch(/grant execute on function public\.assign_counselor_coach_supervision\(uuid, uuid\)\s+to authenticated/i);
    expect(migration).not.toMatch(/delete from public\.supervision_assignments/i);
  });

  it("keeps identical active supervision assignments idempotent and uniqueness protected", () => {
    expect(migration).toMatch(/select \* into current_assignment[\s\S]*?where counselor_group_id = target_counselor_group_id[\s\S]*?and ended_at is null[\s\S]*?for update/i);
    expect(migration).toMatch(/if found and current_assignment\.coach_group_id = target_coach_group_id then\s+return current_assignment\.id;/i);
    expect(readFileSync("supabase/migrations/20260823090000_counselor_coach_supervision.sql", "utf8")).toMatch(/create unique index supervision_assignments_one_active_counselor_idx[\s\S]*?where ended_at is null/i);
  });

  it("keeps the runtime verification transaction rollback-only and covers same-campus, cross-campus, and unauthorized calls", () => {
    expect(verifier).toMatch(/(?:^|\n)begin;/i);
    expect(verifier.trimEnd()).toMatch(/rollback;$/i);
    expect(verifier).toContain("SUPERVISION_CAMPUS_MIGRATION_SQL");
    expect(verifier).toContain("Adam");
    expect(verifier).toContain("John");
    expect(verifier).toContain("admin_same_campus_assignment");
    expect(verifier).toContain("hayward_coach_to_fremont_john_wu_denied");
    expect(verifier).toContain("couple_assignment_denied");
  });
});
