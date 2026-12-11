import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261207193320_intake_review_status_correction.sql", "utf8");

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
});
