import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261221214618_in_app_intake_notifications.sql", "utf8");
const runtime = readFileSync("supabase/tests/in_app_intake_notifications.runtime.sql", "utf8");

describe("New Intake in-app notification migration", () => {
  it("extends the homework row model without changing Homework type or destination requirements", () => {
    expect(migration).toContain("alter column case_session_id drop not null");
    expect(migration).toContain("add column intake_request_id uuid references public.intake_requests(id) on delete restrict");
    expect(migration).toContain("notification_type = 'homework_reopened'");
    expect(migration).toContain("title = 'Homework Reopened'");
    expect(migration).toContain("case_session_id is not null");
    expect(migration).toContain("notification_type = 'new_intake_request'");
    expect(migration).toContain("intake_request_id is not null");
    expect(migration).toContain("create unique index in_app_notifications_new_intake_recipient_unique_idx");
  });

  it("creates transaction-bound deduplicated notifications only for active Admin and scoped Campus Lead recipients", () => {
    expect(migration).toContain("after insert on public.intake_requests");
    expect(migration).toContain("profile.status = 'active' and role.role in ('admin', 'super_admin')");
    expect(migration).toContain("role.role = 'campus_lead'");
    expect(migration).toContain("assignment.campus_id = new.campus_id");
    expect(migration).toContain("select profile.id as profile_id");
    expect(migration).toContain("union\n    select assignment.profile_id");
    expect(migration).toContain("on conflict (recipient_profile_id, intake_request_id)");
    expect(migration).not.toMatch(/role\.role in \([^)]*'coach'|role\.role in \([^)]*'counselor'/);
    expect(migration).toContain("private.send_people_realtime_signal('people:admin', 'in_app_notification_changed')");
    expect(migration).toContain("'people:campus:' || new.campus_id::text");
  });

  it("keeps notification details and read mutations behind current owner and Intake authorization", () => {
    expect(migration).toContain("recipient_profile_id = (select auth.uid())");
    expect(migration).toContain("private.current_user_oversees_campus(request.campus_id)");
    expect(migration).toContain("create policy in_app_notifications_recipient_read");
    expect(migration).toContain("public.list_in_app_notification_page");
    expect(migration).toContain("public.count_unread_in_app_notifications");
    expect(migration).toContain("public.mark_in_app_notification_read");
    expect(migration).toContain("public.mark_all_in_app_notifications_read");
    expect(migration).toContain("revoke all on function public.mark_all_in_app_notifications_read() from public, anon");
    expect(migration).toContain("grant execute on function public.mark_all_in_app_notifications_read() to authenticated");
    expect(migration).not.toMatch(/grant\s+(?:insert|update|all)\s+on\s+public\.in_app_notifications\s+to\s+authenticated/i);
  });

  it("prepares rollback-only coverage for routing, isolation, read state, idempotency and homework compatibility", () => {
    expect(runtime.startsWith("-- Rollback-only runtime contract")).toBe(true);
    expect(runtime).not.toContain("-- APPROVED_MIGRATION_SQL");
    expect(runtime).toMatch(/update public\.intake_requests[\s\S]*status = 'under_review'[\s\S]*status = 'ready_for_review'/);
    expect(runtime).toContain("Campus Lead retained Intake detail access after campus authorization was removed");
    expect(runtime).toContain("Reading notifications changed another recipient state");
    expect(runtime).toContain("Cross-campus private notification topic was visible");
    expect(runtime).toContain("Existing Homework notification Postgres Changes publication was removed");
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
  });
});
