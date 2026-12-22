import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261222214126_campus_lead_intake_couple_invitation_statuses.sql", "utf8").toLowerCase();
const runtime = readFileSync("supabase/tests/campus_lead_intake_couple_invitation_statuses.runtime.sql", "utf8").toLowerCase();

describe("Campus Lead Intake Couple invitation status projection", () => {
  it("requires an active Campus Lead with canonical Intake scope and the request's exact Couple group", () => {
    expect(migration).toContain("auth.uid() is null");
    expect(migration).toContain("private.current_user_has_role(array['campus_lead']::public.app_role[])");
    expect(migration).toContain("private.current_user_can_manage_intake(target_request_id)");
    expect(migration).toContain("invited_group.id = request.invited_group_id");
    expect(migration).toContain("invited_group.campus_id = request.campus_id");
    expect(migration).toContain("invitation.intended_role = 'couple'::public.app_role");
    expect(migration).toContain("person.intake_request_id = request.id");
  });

  it("returns only minimal status fields, grants authenticated execution, and leaves invitation RLS unchanged", () => {
    expect(migration).toContain("returns table(invitation_id uuid, email text, status text)");
    expect(migration).toContain("revoke all on function public.get_campus_lead_intake_couple_invitation_statuses(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_campus_lead_intake_couple_invitation_statuses(uuid) to authenticated");
    expect(migration).not.toContain("create policy");
    expect(migration).not.toContain("grant select on public.invitations");
    expect(migration).not.toContain("token");
  });

  it("prepares rollback-only status, request association, campus, role, and anonymous assertions", () => {
    expect(runtime).toContain("begin;");
    expect(runtime).toContain("-- approved_migration_sql");
    expect(runtime).toContain("'pending'");
    expect(runtime).toContain("'accepted'");
    expect(runtime).toContain("'expired'");
    expect(runtime).toContain("'revoked'");
    expect(runtime).toContain("cross-campus denial");
    expect(runtime).toContain("coach denial");
    expect(runtime).toContain("rollback;");
  });
});
