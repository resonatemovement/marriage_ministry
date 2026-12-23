import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261223172744_delete_intake_notifications_and_invalidate_recipients.sql",
  "utf8",
);
const runtime = readFileSync("supabase/tests/intake_internal_notes.runtime.sql", "utf8");

describe("Intake deletion notification cleanup migration", () => {
  it("keeps the existing deletion RPC service-role-only and retains its locking and safety guards", () => {
    expect(migration).toContain("create or replace function public.delete_disposable_intake_graph(target_intake_id uuid)");
    expect(migration).toContain("security definer\nset search_path = ''");
    expect(migration).toContain("where id = target_intake_id\n  for update");
    expect(migration).toContain("where id = target_intake.invited_group_id\n      and group_type = 'couple'\n    for update");
    expect(migration).toContain("intake_delete_blocker:counseling_case_history");
    expect(migration).toContain("intake_delete_blocker:counselor_assignment_history");
    expect(migration).toContain("intake_delete_blocker:member_in_another_active_team");
    expect(migration).toContain("revoke all on function public.delete_disposable_intake_graph(uuid) from public, anon, authenticated");
    expect(migration).toContain("grant execute on function public.delete_disposable_intake_graph(uuid) to service_role");
  });

  it("removes only this Intake's read and unread notifications and reuses private scoped invalidation", () => {
    expect(migration).toContain("where intake_request_id = target_intake_id;");
    expect(migration).not.toMatch(/delete\s+from\s+public\.in_app_notifications[\s\S]{0,180}where\s+recipient_profile_id/i);
    expect(migration).not.toContain("read_at is null");
    expect(migration).toContain("notification.intake_request_id = target_intake_id");
    expect(migration).toContain("role.role in ('admin', 'super_admin')");
    expect(migration).toContain("assignment.campus_id = target_intake.campus_id");
    expect(migration).toContain("private.send_people_realtime_signal(\n      'people:admin', 'in_app_notification_changed'");
    expect(migration).toContain("'people:campus:' || target_intake.campus_id::text");
    expect(migration).not.toMatch(/alter\s+table\s+public\.in_app_notifications[\s\S]*?drop\s+constraint/i);
    expect(migration.trimEnd().endsWith("commit;")).toBe(true);
  });

  it("prepares rollback-only coverage for deletion, failure atomicity, isolation, and private Realtime", () => {
    expect(runtime).toContain("deletion fixture covers read and unread notifications plus an unrelated notification");
    expect(runtime).toContain("ineligible deletion rolls back notification removal and preserves linked records");
    expect(runtime).toContain("failure after notification cleanup rolls back notification deletion and Realtime messages");
    expect(runtime).toContain("successful deletion routes invalidations only to Admin and affected campus scopes");
    expect(runtime).toContain("notification deletion Realtime signal exposes payload or is not private");
    expect(runtime).toContain("eligible deletion removes linked notifications, notes, and revisions while preserving unrelated notification");
    expect(runtime).toContain("rollback;");
    expect(runtime).toContain("assertions<>25");
  });
});
