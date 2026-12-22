import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261218220515_staff_member_order_and_details.sql", "utf8");
const pending = readFileSync("supabase/migrations/20261218000651_pending_invitation_edit.sql", "utf8");

describe("unapplied member management migration contracts", () => {
  it("persists staff position separately on invitations and memberships and derives historic order from creation audit", () => {
    expect(migration).toContain("alter table public.invitations add column member_position");
    expect(migration).toContain("alter table public.group_members add column member_position");
    expect(migration).toContain("e.event_type = 'invitation.created'");
    expect(migration).toContain("ranked.audited_count = 2");
    expect(migration).toContain("ranked.distinct_times = 2");
    expect(migration).toContain("'team.members_reordered'");
    expect(migration).toContain("current_keys is distinct from expected_member_keys");
  });
  it("keeps registered email immutable and checks campus/role before updating profiles", () => {
    const edit = migration.slice(migration.indexOf("create function public.update_managed_member_details"));
    expect(edit).toContain("member.email is distinct from expected_email");
    expect(edit).not.toContain("next_email");
    expect(edit).toContain("private.current_user_oversees_campus");
    expect(edit).toContain("'profile.details_updated'");
    expect(edit).toContain("r.role in ('admin','super_admin','author','campus_lead')");
  });
  it("retains pending email correction and adds phone/gender without changing identity lifecycle", () => {
    expect(pending).toContain("alter table public.invitations add column gender");
    expect(pending).toContain("email_changed");
    expect(pending).toContain("new_phone");
    expect(pending).toContain("new_gender");
    expect(pending).toContain("invitation.details_updated");
  });
});
