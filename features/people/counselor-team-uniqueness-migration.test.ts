import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../../supabase/migrations/20261211143000_guard_active_counselor_team_membership.sql", import.meta.url), "utf8");
const invitations = readFileSync(new URL("../../supabase/migrations/20260913110000_add_phone_and_couple_support_to_invitations.sql", import.meta.url), "utf8");

describe("active Counselor Team membership boundary", () => {
  it("rejects existing duplicates before installing a trigger and serializes concurrent member changes", () => {
    expect(migration).toContain("lock table public.group_members, public.groups in share row exclusive mode");
    expect(migration).toContain("having count(distinct m.group_id) > 1");
    expect(migration).toContain("before insert or update of group_id, profile_id, ended_at on public.group_members");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("for share");
    expect(migration).toContain("m.ended_at is null and g.active and g.group_type = 'counselor_team'");
  });

  it("guards team reactivation while leaving other team types and ended memberships available", () => {
    expect(migration).toContain("before update of active, group_type on public.groups");
    expect(migration).toContain("new.active and new.group_type = 'counselor_team'");
    expect(migration).toContain("if new.ended_at is not null then return new;");
    expect(migration).not.toMatch(/delete\s+from\s+public\./i);
  });

  it("retains server validation for invitations and acceptance", () => {
    expect(invitations).toContain("private.invitation_auth_email_exists(normalized_email)");
    expect(invitations).toContain("select 1 from public.profiles where email = normalized_email");
    expect(invitations).toContain("select 1 from public.invitations where email = normalized_email and status = 'pending'");
    expect(invitations).toContain("Profile already belongs to another active group of this type");
  });
});
