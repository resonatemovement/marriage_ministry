import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261229184436_view_as_counseling_contact_read.sql", "utf8").toLowerCase();
const volatilityCorrection = readFileSync("supabase/migrations/20261229220000_view_as_contact_rpc_volatility.sql", "utf8").toLowerCase();
const runtime = readFileSync("supabase/tests/view_as_counseling_contact_read.runtime.sql", "utf8").toLowerCase();

describe("View As counseling contact read RPC", () => {
  it("uses only the database-validated private View As subject and preserves direct login RPC", () => {
    expect(migration).toContain("private.get_current_view_as_context()");
    expect(migration).toContain("context ->> 'actorprofileid'");
    expect(migration).toContain("context ->> 'subjectprofileid'");
    expect(migration).not.toContain("target_profile_id");
    expect(migration).not.toContain("target_role");
    expect(migration).toContain("grant execute on function public.get_view_as_counseling_contact_group(uuid, uuid) to authenticated");
    expect(migration).toContain("from public, anon, service_role");
  });

  it("rechecks active subject role, operational team membership, active assignment, and Couple/Case match", () => {
    expect(migration).toContain("subject_profile.status = 'active'");
    expect(migration).toContain("subject_role.role::text = target.workspace");
    expect(migration).toContain("subject_team.group_type::text = case target.workspace");
    expect(migration).toContain("subject_membership.ended_at is null");
    expect(migration).toContain("assignment.assignment_type = 'counselor'");
    expect(migration).toContain("assignment.ended_at is null");
    expect(migration).toContain("target_group_id = authorized_case.couple_group_id");
  });

  it("keeps the context-refreshing RPC volatile and verifies that database property", () => {
    expect(volatilityCorrection).toContain("create or replace function public.get_view_as_counseling_contact_group(");
    expect(volatilityCorrection).toContain("language sql\nvolatile\nsecurity definer");
    expect(volatilityCorrection).toContain("private.get_current_view_as_context()");
    expect(volatilityCorrection).toContain("grant execute on function public.get_view_as_counseling_contact_group(uuid, uuid) to authenticated");
    expect(runtime).toContain("provolatile");
    expect(runtime).toContain("must permit the validated session lifecycle check");
  });

  it("prepares rollback-only parity, cross-case, wrong-group, actor, anonymous, and grant checks", () => {
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
    for (const assertion of ["normal_rows", "view_rows is distinct from normal_rows", "cross-campus couple", "unrelated case/couple", "inactive impersonated subject", "non-couple target group", "non-super-admin actor", "anonymous caller", "execution grants"]) {
      expect(runtime).toContain(assertion);
    }
  });
});
