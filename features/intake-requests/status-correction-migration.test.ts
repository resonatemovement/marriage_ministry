import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261207193320_intake_review_status_correction.sql", "utf8");
const forwardMigration = readFileSync("supabase/migrations/20261222185755_allow_campus_lead_intake_status_correction.sql", "utf8");
const runtimeContract = readFileSync("supabase/tests/intake_review_status_correction.runtime.sql", "utf8");

describe("Intake review status correction migration contract", () => {
  it("defines a separate, narrowly scoped Admin/Super Admin RPC", () => {
    expect(migration).toContain("create or replace function public.correct_intake_request_review_status(");
    expect(migration).toContain("array['admin', 'super_admin']::public.app_role[]");
    expect(migration).toContain("(select auth.uid())");
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("revoke execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) from public, anon");
    expect(migration).toContain("grant execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) to authenticated");
  });

  it("allows only the two review-status directions and locks/rechecks the current row", () => {
    expect(migration).toContain("where request.id = target_request_id\n   for update");
    expect(migration).toContain("current_request.status = 'ready_for_review' and target_status = 'under_review'");
    expect(migration).toContain("current_request.status = 'under_review' and target_status = 'ready_for_review'");
    expect(migration).toContain("raise exception 'Invalid Intake Request status correction'");
  });

  it("blocks invitation, Couple, and Counseling Case history without deleting or dispatching anything", () => {
    expect(migration).toContain("from public.invitations as invitation");
    expect(migration).toContain("current_request.invited_group_id is not null");
    expect(migration).toContain("couple_group.group_type = 'couple'::public.group_type");
    expect(migration).toContain("from public.counseling_cases as counseling_case");
    expect(migration).toContain("insert into public.intake_request_status_history");
    expect(migration).toContain("insert into public.audit_events");
    expect(migration).not.toMatch(/\b(delete|send|perform)\b/i);
  });

  it("extends correction through the existing campus authorization and View As guards", () => {
    expect(forwardMigration).toContain("private.current_user_can_manage_intake(target_request_id)");
    expect(forwardMigration).toContain("perform public.assert_view_as_writes_allowed()");
    expect(forwardMigration).toContain("insert into public.intake_request_status_history");
    expect(forwardMigration).toContain("'Status corrected by Admin or Campus Lead'");
    expect(forwardMigration).toContain("'intake_request.status_corrected'");
    expect(forwardMigration).toContain("revoke execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) from public, anon");
    expect(forwardMigration).toContain("grant execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) to authenticated");
    expect(forwardMigration).not.toMatch(/create\s+table|create\s+trigger|insert\s+into\s+public\.in_app_notifications/i);
    expect(forwardMigration).not.toMatch(/resend|send.*email|invite_intake_request/i);
  });

  it("exercises installed RPC behavior with authenticated rollback-only role contexts", () => {
    expect(runtimeContract.trimStart().startsWith("-- Rollback-only")).toBe(true);
    expect(runtimeContract).toContain("begin;");
    expect(runtimeContract.trimEnd().endsWith("rollback;")).toBe(true);
    expect(runtimeContract).toContain("set local role authenticated");
    expect(runtimeContract).toContain("set local role anon");
    expect(runtimeContract).toContain("anonymous RPC execution denial");
    expect(runtimeContract).toContain("request.jwt.claim.sub");
    expect(runtimeContract).toContain("active Admin organization-wide correction");
    expect(runtimeContract).toContain("active Super Admin organization-wide correction");
    expect(runtimeContract).toContain("active Campus Lead same-campus correction");
    expect(runtimeContract).toContain("Campus Lead cross-campus denial");
    expect(runtimeContract).toContain("inactive Campus Lead denial");
    expect(runtimeContract).toContain("Super Admin View As mutation denial");
    expect(runtimeContract).toContain("notification_count");
    expect(runtimeContract).toContain("delivery_count");
    expect(runtimeContract).toContain("dashboard_invalidated");
    expect(runtimeContract).toContain("intake_request_status_history");
    expect(runtimeContract).toContain("audit_events");
  });
});
