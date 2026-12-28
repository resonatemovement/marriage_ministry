import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261228130000_meeting_cancellation_notifications.sql", "utf8");
const runtime = readFileSync("supabase/tests/meeting_cancellation.runtime.sql", "utf8");
const delivery = readFileSync("features/notifications/meeting-notifications.ts", "utf8");
const reminders = readFileSync("features/notifications/homework-reminders.ts", "utf8");

describe("meeting cancellation persistence and safeguards", () => {
  it("persists actor/time and a nonnegative, forward-advancing calendar sequence", () => {
    expect(migration).toContain("add column cancelled_at timestamptz");
    expect(migration).toContain("add column cancelled_by uuid references public.profiles(id)");
    expect(migration).toContain("add column calendar_sequence integer not null");
    expect(migration).toContain("calendar_sequence_nonnegative");
    expect(migration).toContain("calendar_sequence = greatest(calendar_sequence + 1");
  });

  it("authorizes only current meeting cancellation and applies the canonical View As guard", () => {
    expect(migration).toContain("perform public.assert_view_as_writes_allowed()");
    expect(migration).toContain("private.current_user_can_manage_counseling_case(target_case_id)");
    expect(migration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(migration).toContain("completed_at is null and cancelled_at is null");
    expect(migration).toContain("Only the current scheduled Meeting can be cancelled");
    expect(migration).toContain("revoke all on function public.cancel_case_session_meeting(uuid) from public, anon, authenticated");
    expect(migration).toContain("grant execute on function public.cancel_case_session_meeting(uuid) to authenticated");
  });

  it("keeps cancelled meetings out of reminder selection and blocks obsolete invitation deliveries", () => {
    expect(reminders).toContain('.is("cancelled_at", null)');
    expect(delivery).toContain("cancellationKind !== Boolean(context.raw.cancelled_at)");
    expect(delivery).toContain("Meeting changed before this notification could be submitted.");
    expect(delivery).toContain("meetingNotificationEventMatchesState");
    expect(migration).toContain("protect_cancelled_meeting_completion");
  });

  it("uses a rollback-only authenticated contract for success, duplicate, unauthorized, View As, and anonymous cases", () => {
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
    expect(runtime).toContain("public.cancel_case_session_meeting(fixture.meeting_id)");
    expect(runtime).toContain("Duplicate cancellation advanced calendar sequence");
    expect(runtime).toContain("Existing initial scheduling and subsequent rescheduling reactivate with a higher calendar sequence");
    expect(runtime).toContain("Unrelated Couple cancellation was not denied");
    expect(runtime).toContain("View As cancellation was not denied");
    expect(runtime).toContain("Anonymous cancellation call was allowed");
    expect(runtime).not.toContain("resend.emails.send");
  });

  it("reactivates a cancelled Initial Meeting through the existing scheduling RPC", () => {
    const initialSchedule = migration.slice(
      migration.indexOf("create or replace function public.schedule_initial_case_meeting"),
      migration.indexOf("create or replace function public.schedule_followup_case_session_meeting"),
    );
    expect(initialSchedule).toContain("cancelled_at = null");
    expect(initialSchedule).toContain("cancelled_by = null");
    expect(initialSchedule).toContain("calendar_sequence = case when cancelled_at is not null");
    expect(runtime).toContain("Existing initial scheduling and subsequent rescheduling reactivate with a higher calendar sequence");
  });
});
