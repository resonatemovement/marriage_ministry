import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261217160000_campus_lead_invitation_resend.sql", "utf8");
const nullCampusCorrection = readFileSync("supabase/migrations/20261217170000_allow_null_campus_for_verified_pending_resends.sql", "utf8");

describe("Campus Lead invitation resend migration contract", () => {
  it("scopes reads and resend writes to pending operational invitations in an overseen active campus", () => {
    expect(migration).toContain("private.current_user_has_role(array['campus_lead']::public.app_role[])");
    expect(migration).toContain("private.current_user_oversees_campus(invitation.campus_id)");
    expect(migration).toContain("campus.active");
    expect(migration).toContain("target_group.active");
    expect(migration).toContain("invitation.status = 'pending'");
    expect(migration).toContain("when 'couple' then 'couple'");
    expect(migration).toContain("when 'coach' then 'coach_team'");
    expect(migration).toContain("when 'counselor' then 'counselor_team'");
    expect(migration).toContain("target_role.role::text <> invitation.intended_role::text");
    expect(migration).toContain("private.can_manage_campus_lead_invitation(invitation.id)");
  });

  it("returns safe invitation delivery summaries and keeps writer RPCs narrowly granted", () => {
    expect(migration).toContain("last_delivery_succeeded_at timestamptz, delivery_error_category text");
    expect(migration).toContain("auth.users target_auth");
    expect(migration).toContain("invitation.auth_user_id");
    for (const rpc of ["get_campus_lead_invitation_for_resend", "get_campus_lead_pending_group_invitations", "record_campus_lead_invitation_auth_identity", "record_campus_lead_invitation_delivery", "record_campus_lead_invitation_resend"]) {
      expect(migration).toContain(`revoke all on function public.${rpc}`);
      expect(migration).toContain(`grant execute on function public.${rpc}`);
    }
    expect(migration).not.toMatch(/invitation_token|recovery_token|magic_link|private_key/i);
    expect(migration).not.toMatch(/create table|insert into public\.invitations|delete from public\.(profiles|groups|group_members)|profile_roles.*insert/i);
    expect(migration).toContain("invitation.resent");
  });
});

describe("pre-acceptance null-campus invitation correction", () => {
  it("keeps pending identity, email, team, campus scope, and role checks while allowing only null or matching profile campus", () => {
    for (const condition of ["invitation.status='pending'", "target_group.campus_id=invitation.campus_id", "private.current_user_oversees_campus(invitation.campus_id)", "lower(target_auth.email)=lower(invitation.email)", "target_profile.status<>'invited'", "target_role.role::text<>invitation.intended_role::text", "target_member.group_id<>invitation.group_id"]) {
      expect(nullCampusCorrection).toContain(condition);
    }
    expect(nullCampusCorrection).toContain("target_profile.campus_id is not null and target_profile.campus_id<>invitation.campus_id");
    expect(nullCampusCorrection).toContain("when 'couple' then 'couple' when 'coach' then 'coach_team' when 'counselor' then 'counselor_team'");
  });
});
