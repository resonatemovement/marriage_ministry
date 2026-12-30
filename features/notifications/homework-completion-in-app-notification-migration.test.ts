import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261229120000_homework_completion_in_app_notifications.sql", "utf8");
const foundation = readFileSync("supabase/migrations/20261119120000_homework_completion_recipient_deliveries.sql", "utf8");
const recipientEligibility = foundation.slice(
  foundation.indexOf("create or replace function private.homework_completion_delivery_profile_is_eligible"),
  foundation.indexOf("revoke all on function private.homework_completion_delivery_profile_is_eligible"),
);
const realtime = readFileSync("features/notifications/in-app-notification-realtime.tsx", "utf8");
const runtime = readFileSync("supabase/tests/homework_paired_response_runtime.sql", "utf8");
const recipientRuntime = readFileSync("supabase/tests/homework_completion_recipient_delivery_runtime.sql", "utf8");

describe("Homework completion in-app notification correction", () => {
  it("adds a cycle-linked notification type with one row per recipient and completion cycle", () => {
    expect(migration).toContain("add column homework_completion_notification_id uuid");
    expect(migration).toContain("notification_type = 'homework_completed'");
    expect(migration).toContain("title = 'Homework Completed'");
    expect(migration).toContain("unique index in_app_notifications_homework_completion_recipient_unique_idx");
    expect(migration).toContain("(recipient_profile_id, homework_completion_notification_id)");
    expect(migration).toContain("on conflict (recipient_profile_id, homework_completion_notification_id)");
  });

  it("reuses the canonical active Counselor-of-record recipient snapshot for Counselor, Coach, and Campus Lead teams", () => {
    expect(foundation).toContain("assignment.assignment_type = 'counselor'");
    expect(foundation).toContain("when 'counselor_team' then 'counselor'::public.app_role");
    expect(foundation).toContain("when 'coach_team' then 'coach'::public.app_role");
    expect(foundation).toContain("when 'campus_lead_team' then 'campus_lead'::public.app_role");
    expect(recipientEligibility).toContain("team.group_type in ('counselor_team','coach_team','campus_lead_team')");
    expect(recipientEligibility).toContain("when 'counselor_team' then 'counselor'::public.app_role");
    expect(recipientEligibility).toContain("when 'coach_team' then 'coach'::public.app_role");
    expect(recipientEligibility).toContain("when 'campus_lead_team' then 'campus_lead'::public.app_role");
    expect(recipientEligibility).toContain("team.id = assignment.assigned_group_id");
    expect(migration).toContain("unnest(new.recipient_profile_ids)");
    expect(migration).toContain("private.homework_completion_delivery_profile_is_eligible(");
    expect(migration).not.toMatch(/role_map\.role\s*=\s*'admin'|role_map\.role\s*=\s*'super_admin'/);
    expect(migration).not.toContain("supervises_counseling_case");
  });

  it("creates notifications atomically only for the queued complete cycle, with the Couple and Session summary", () => {
    expect(migration).toContain("after insert on public.homework_completion_notifications");
    expect(migration).toContain("new.status <> 'pending'");
    expect(migration).toContain("couple_display_name || ' have completed their Homework for '");
    expect(migration).toContain("case_session.title");
    expect(migration).toContain("cardinality(new.recipient_profile_ids) not between 1 and 2");
    expect(foundation).toContain("having count(profile.id) filter (where role_map.profile_id is not null) between 1 and 2");
    expect(migration).toContain("member_position nulls last, person.profile_id");
    expect(migration).toContain("/workspace/cases/' || case_session.counseling_case_id::text || '?tab=homework'");
    expect(migration).toContain("when notification.notification_type = 'homework_completed' and case_session.id is not null");
    expect(runtime).toContain("Exactly one initial completion cycle was not queued");
  });

  it("keeps the existing recipient-owned bell, Homework route, and Realtime refresh path", () => {
    expect(migration).toContain("on delete restrict");
    expect(realtime).toContain("payload.new.notification_type === \"homework_completed\"");
    expect(migration).toContain("security invoker");
    expect(migration).toContain("when notification.notification_type = 'homework_completed' and case_session.id is not null");
    expect(migration).toContain("/workspace/cases/' || case_session.counseling_case_id::text || '?tab=homework'");
    expect(migration).toContain("grant execute on function public.list_in_app_notification_page(uuid, timestamptz, uuid, integer) to authenticated");
    expect(runtime).toContain("assert not exists (select 1 from public.homework_completion_notifications");
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
  });

  it("keeps the paired-submit verifier on the current recipient-scoped worker API", () => {
    expect(runtime).toContain("public.claim_due_homework_completion_recipient_deliveries(1)");
    expect(runtime).not.toContain("perform * from public.claim_due_homework_completion_notifications(");
    expect(runtime).not.toContain("grant execute on function public.request_homework_completion_notification_recovery");
    expect(runtime).toContain("recipient-level runtime contract rather than this paired-submit contract");
    expect(recipientRuntime).toContain("public.claim_due_homework_completion_recipient_deliveries(10)");
    expect(recipientRuntime).toContain("Transient failure did not schedule an independent retry");
    expect(recipientRuntime).toContain("Admin recovery reservation was not one-time");
  });
});
