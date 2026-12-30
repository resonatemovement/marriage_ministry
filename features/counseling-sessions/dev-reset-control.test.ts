import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const control = readFileSync("features/counseling-sessions/dev-reset-control.tsx", "utf8");
const action = readFileSync("features/counseling-sessions/actions.ts", "utf8");
const route = readFileSync("app/workspace/cases/[caseId]/page.tsx", "utf8");
const migration = readFileSync("supabase/migrations/20261012160000_dev_reset_counseling_journey.sql", "utf8");
const unassignmentMigration = readFileSync("supabase/migrations/20261012161000_dev_reset_counseling_journey_unassign_homework.sql", "utf8");
const cleanSlateMigration = readFileSync("supabase/migrations/20261012162000_dev_reset_clean_slate_audit_cleanup.sql", "utf8");
const notificationResetMigration = readFileSync("supabase/migrations/20261125172835_dev_reset_homework_completion_notification_cleanup.sql", "utf8");
const sessionDependencyResetMigration = readFileSync("supabase/migrations/20261125174005_dev_reset_session_dependent_records.sql", "utf8");
const counselorSnapshotResetMigration = readFileSync("supabase/migrations/20261204015249_dev_reset_counselor_material_snapshot_cleanup.sql", "utf8");
const homeworkNotificationResetMigration = readFileSync("supabase/migrations/20261229130000_dev_reset_homework_completion_in_app_cleanup.sql", "utf8");
const resetRuntimeVerifier = readFileSync("supabase/tests/homework_completion_recipient_delivery_runtime.sql", "utf8");

describe("DEV counseling journey reset", () => {
  it("renders only behind the server-side DEV Super Admin condition and requires exact confirmation", () => {
    expect(route).toContain('identity.roles.includes("super_admin") && isDevCounselingProject()');
    expect(route).toContain("canResetCounselingJourney={canResetCounselingJourney}");
    expect(control).toContain('confirmation !== "RESET"');
    expect(control).toContain('name="confirmation"');
    expect(control).toContain("permanently erases this case’s Session, Meeting, released Material, and Homework lifecycle data");
    expect(control).toContain("Session-linked inbox notices and Homework completion notification history");
    expect(control).toContain("Assessment schedules and results are retained but detached");
    expect(action).toContain('await requireOneOfRoles(["super_admin"], "/workspace")');
    expect(action).toContain('confirmation !== "RESET"');
    expect(action).toContain("if (!isDevCounselingProject())");
    expect(control).toContain('confirmation !== "RESET"');
  });

  it("reports reset success/failure with one safe toast and preserves reset confirmation safeguards", () => {
    expect(control).toContain("showErrorToast(result.error)");
    expect(control).toContain('showSuccessToast("DEV counseling case reset successfully.")');
    expect(control).toContain("disabled={pending || confirmation !== \"RESET\"}");
    expect(control).not.toContain("Journey reset.");
    expect(control).not.toContain("role=\"alert\"");
    expect(control).not.toContain("role=\"status\"");
  });

  it("limits the database capability to DEV-issued Super Admin calls with exact RESET", () => {
    expect(migration).toContain("lctkqjjkhpyootwvttvj");
    expect(migration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(migration).toContain("auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'");
    expect(migration).toContain("reset_confirmation is distinct from 'RESET'");
    expect(migration).toContain("revoke execute on function public.reset_counseling_journey(uuid, text) from public, anon, authenticated");
    expect(migration).toContain("grant execute on function public.reset_counseling_journey(uuid, text) to authenticated");
  });

  it("removes lifecycle rows and restores matched without rewriting setup or base history", () => {
    expect(migration).toContain("delete from public.case_session_meetings");
    expect(migration).toContain("delete from public.case_session_material_blocks");
    expect(migration).toContain("delete from public.case_sessions");
    expect(migration).toContain("delete from public.homework_answers");
    expect(migration).toContain("delete from public.homework_participant_progress");
    expect(migration).toContain("delete from public.homework_assignment_revisions");
    expect(migration).toContain("delete from public.homework_assignments");
    expect(migration).toContain("delete from public.notification_deliveries");
    expect(migration).toContain("history.id > coalesce(");
    expect(migration).toContain("matched.to_status = 'matched'");
    expect(migration).toContain("set status = 'matched', closed_at = null");
    expect(migration).not.toMatch(/insert\s+into\s+public\.(audit_events|homework_audit_events|case_status_history)/i);
    expect(migration).not.toMatch(/(?:delete|update)\s+public\.(homework_audit_events|case_assignments|assessment_documents|profiles|groups|sessions|session_material_blocks)/i);
    expect(unassignmentMigration).toContain("perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)");
    expect(unassignmentMigration).toContain("set unassigned_at = now(), unassigned_by = actor");
    expect(unassignmentMigration).toContain("grant execute on function public.reset_counseling_journey(uuid, text) to authenticated");
  });

  it("erases lifecycle audit/history and all case Homework assignments without adding reset history", () => {
    expect(cleanSlateMigration).toContain("delete from public.homework_audit_events event");
    expect(cleanSlateMigration).toContain("delete from public.homework_assignments assignment");
    expect(cleanSlateMigration).toContain("event.homework_assignment_id = assignment.id");
    expect(cleanSlateMigration).toContain("assignment.counseling_case_id = target_case_id");
    expect(cleanSlateMigration).toContain("delete from public.audit_events event");
    expect(cleanSlateMigration).toContain("event.entity_type = 'case_session'");
    expect(cleanSlateMigration).toContain("event.entity_id = any(lifecycle_session_ids)");
    expect(cleanSlateMigration).toContain("reset_case_id = (select assignment.counseling_case_id");
    expect(cleanSlateMigration).toContain("auth.jwt() ->> 'iss' = 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'");
    expect(cleanSlateMigration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(cleanSlateMigration).not.toMatch(/insert\s+into\s+public\.(audit_events|homework_audit_events|case_status_history)/i);
    expect(cleanSlateMigration).not.toMatch(/(?:delete|update)\s+public\.(case_assignments|assessment_documents|profiles|groups|sessions|session_material_blocks)/i);
    expect(migration).toContain("history.id > coalesce(");
    expect(migration).toContain("matched.to_status = 'matched'");
    expect(migration).toContain("set status = 'matched', closed_at = null");
  });

  it("scopes notification-history deletion to the locked DEV Super Admin reset transaction", () => {
    expect(notificationResetMigration).toContain("private.dev_reset_may_delete_homework_notification");
    expect(notificationResetMigration).toContain("current_setting('app.dev_reset_counseling_case_id', true)");
    expect(notificationResetMigration).toContain("notification.counseling_case_id::text = reset_case_id");
    expect(notificationResetMigration).toContain("auth.uid() is null");
    expect(notificationResetMigration).toContain("https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1");
    expect(notificationResetMigration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(notificationResetMigration).toContain("revoke all on function private.dev_reset_may_delete_homework_notification(uuid)");
    expect(notificationResetMigration).toContain("from public, anon, authenticated, service_role");
    expect(notificationResetMigration).toContain("where case_row.id = target_case_id\n  for update");
    expect(notificationResetMigration).toContain("reset_confirmation is distinct from 'RESET'");
    expect(notificationResetMigration).toContain("perform set_config('app.dev_reset_counseling_case_id', target_case_id::text, true)");
    expect(notificationResetMigration).toContain("perform set_config('app.dev_reset_counseling_case_id', '', true)");
    expect(notificationResetMigration).toContain("grant execute on function public.reset_counseling_journey(uuid, text) to authenticated");
    expect(notificationResetMigration).not.toMatch(/grant\s+execute\s+on\s+function\s+private\.dev_reset_may_delete_homework_notification/i);
  });

  it("removes recipient history leaves-first and retains the existing reset data boundary", () => {
    const deleteOrder = [
      "delete from public.homework_completion_notification_provider_evidence",
      "delete from public.homework_completion_notification_events",
      "delete from public.homework_completion_notification_payloads",
      "delete from public.homework_completion_notification_attempts",
      "delete from public.homework_completion_notification_deliveries",
      "delete from public.homework_completion_notifications notification",
      "perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)",
    ].map((fragment) => notificationResetMigration.indexOf(fragment));
    expect(deleteOrder.every((index) => index >= 0)).toBe(true);
    expect(deleteOrder).toEqual([...deleteOrder].sort((left, right) => left - right));
    expect(notificationResetMigration).toContain("notification.counseling_case_id = target_case_id");
    expect(notificationResetMigration).not.toMatch(/(?:delete|update)\s+public\.(case_assignments|assessment_documents|profiles|groups|sessions|session_material_blocks)/i);
    expect(notificationResetMigration).toContain("perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)");
  });

  it("cleans only selected Session inbox notices and detaches, rather than deletes, assessment history", () => {
    expect(sessionDependencyResetMigration).toContain("notification.case_session_id = any(lifecycle_session_ids)");
    expect(sessionDependencyResetMigration).toContain("schedule.counseling_case_id = target_case_id");
    expect(sessionDependencyResetMigration).toContain("schedule.case_session_id = any(lifecycle_session_ids)");
    expect(sessionDependencyResetMigration).toContain("schedule.progression_case_session_id = any(lifecycle_session_ids)");
    expect(sessionDependencyResetMigration).toContain("set case_session_id = null");
    expect(sessionDependencyResetMigration).toContain("progression_case_session_id = null");
    expect(sessionDependencyResetMigration).not.toMatch(/delete\s+from\s+public\.assessment_(case_schedules|participant_assignments|attempts|responses)/i);
    expect(sessionDependencyResetMigration).not.toMatch(/(?:delete|update)\s+public\.(case_assignments|profiles|groups|assessment_documents)/i);
    expect(sessionDependencyResetMigration).toContain("auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'");
    expect(sessionDependencyResetMigration).toContain("reset_confirmation is distinct from 'RESET'");
    const cleanupBeforeSessionDelete = [
      "delete from public.in_app_notifications notification",
      "update public.assessment_case_schedules schedule",
      "perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)",
    ].map((fragment) => sessionDependencyResetMigration.indexOf(fragment));
    expect(cleanupBeforeSessionDelete.every((index) => index >= 0)).toBe(true);
    expect(cleanupBeforeSessionDelete).toEqual([...cleanupBeforeSessionDelete].sort((left, right) => left - right));
  });

  it("deletes only selected Case Session Counselor Material snapshots before lifecycle deletion", () => {
    const cleanupOrder = [
      "delete from public.case_session_counselor_material_snapshots snapshot",
      "perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)",
    ].map((fragment) => counselorSnapshotResetMigration.indexOf(fragment));
    expect(cleanupOrder.every((index) => index >= 0)).toBe(true);
    expect(cleanupOrder).toEqual([...cleanupOrder].sort((left, right) => left - right));
    expect(counselorSnapshotResetMigration).toContain("snapshot.case_session_id = any(lifecycle_session_ids)");
    expect(counselorSnapshotResetMigration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(counselorSnapshotResetMigration).toContain("auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'");
    expect(counselorSnapshotResetMigration).toContain("reset_confirmation is distinct from 'RESET'");
    expect(counselorSnapshotResetMigration).toContain("where case_row.id = target_case_id\n  for update");
    expect(counselorSnapshotResetMigration).toContain("grant execute on function public.reset_counseling_journey(uuid, text) to authenticated");
    expect(counselorSnapshotResetMigration).not.toMatch(/delete\s+from\s+public\.session_counselor_material_(versions|pages)/i);
    expect(counselorSnapshotResetMigration).not.toMatch(/(?:delete|update)\s+public\.(case_assignments|assessment_documents|profiles|groups|sessions|session_material_blocks)/i);
  });

  it("verifies snapshot reset, published-version retention, rollback, and no-snapshot compatibility", () => {
    expect(resetRuntimeVerifier).toContain("begin;");
    expect(resetRuntimeVerifier).toContain("insert into public.case_session_counselor_material_snapshots");
    expect(resetRuntimeVerifier).toContain("'completed',(ctx->>'revision')::uuid");
    expect(resetRuntimeVerifier).toContain("Successful reset retained a Case Session Counselor Material snapshot");
    expect(resetRuntimeVerifier).toContain("Reset removed the reusable published Counselor Material version");
    expect(resetRuntimeVerifier).toContain("$reset_without_counselor_material$");
    expect(resetRuntimeVerifier.trimEnd().endsWith("rollback;")).toBe(true);
  });

  it("preserves the restrictive completion FK and removes only selected-case completion notices before their parents", () => {
    expect(homeworkNotificationResetMigration).toContain("inbox.homework_completion_notification_id = completion.id");
    expect(homeworkNotificationResetMigration).toContain("inbox.notification_type = 'homework_completed'");
    expect(homeworkNotificationResetMigration).toContain("completion.counseling_case_id = target_case_id");
    expect(homeworkNotificationResetMigration).toContain("delete from public.homework_completion_notifications notification");
    expect(homeworkNotificationResetMigration).toContain("people:notification:' || notification_recipient_id::text");
    expect(homeworkNotificationResetMigration).toContain("current_user_is_active()");
    expect(homeworkNotificationResetMigration).toContain("split_part(realtime.topic(), ':', 3)::uuid = (select auth.uid())");
    expect(homeworkNotificationResetMigration).toContain("on realtime.messages as restrictive for select to authenticated");
    expect(homeworkNotificationResetMigration).toContain("private.send_people_realtime_signal(");
    expect(homeworkNotificationResetMigration).toContain("reset_confirmation is distinct from 'RESET'");
    expect(homeworkNotificationResetMigration).toContain("auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'");
    expect(homeworkNotificationResetMigration).not.toMatch(/drop\s+constraint[^;]*homework_completion_notification_id/i);
    expect(homeworkNotificationResetMigration).not.toMatch(/on\s+delete\s+cascade/i);
    const cleanupOrder = [
      "delete from public.in_app_notifications inbox",
      "delete from public.homework_completion_notifications notification",
      "perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation)",
      "foreach notification_recipient_id in array notification_recipient_ids loop",
    ].map((fragment) => homeworkNotificationResetMigration.indexOf(fragment));
    expect(cleanupOrder.every((index) => index >= 0)).toBe(true);
    expect(cleanupOrder).toEqual([...cleanupOrder].sort((left, right) => left - right));
  });

  it("keeps verifier cleanup service-only and scopes its notification-history exception to selected synthetic Cases", () => {
    expect(homeworkNotificationResetMigration).toContain("create or replace function public.cleanup_verifier_relationship_artifacts()");
    expect(homeworkNotificationResetMigration).toContain("where name like 'verify-cross-campus-counseling-%'");
    expect(homeworkNotificationResetMigration).toContain("Verifier relationship cleanup is available only to the DEV service role");
    expect(homeworkNotificationResetMigration).toContain("auth.jwt() ->> 'role' is distinct from 'service_role'");
    expect(homeworkNotificationResetMigration).toContain("set_config('app.dev_reset_verifier_cleanup_case_id', case_id::text, true)");
    expect(homeworkNotificationResetMigration).toContain("auth.jwt() ->> 'role' = 'service_role'");
    expect(homeworkNotificationResetMigration).toContain("verifier_case_id = reset_case_id");
    expect(homeworkNotificationResetMigration).toContain("revoke all on function public.cleanup_verifier_relationship_artifacts() from public, anon, authenticated");
    expect(homeworkNotificationResetMigration).toContain("grant execute on function public.cleanup_verifier_relationship_artifacts() to service_role");
    expect(homeworkNotificationResetMigration).not.toContain("grant execute on function public.cleanup_verifier_relationship_artifacts() to authenticated");
    expect(homeworkNotificationResetMigration).toContain("create or replace function private.validate_homework_audit_ownership()");
    expect(homeworkNotificationResetMigration).toContain("verifier_case_id = reset_case_id");
    expect(homeworkNotificationResetMigration).toContain("assignment.counseling_case_id = case_id");
  });

  it("cleans the complete synthetic Case dependency graph in FK order without broadening history cleanup", () => {
    const verifierCleanupMigration = homeworkNotificationResetMigration.slice(
      homeworkNotificationResetMigration.indexOf("create or replace function public.cleanup_verifier_relationship_artifacts()"),
      homeworkNotificationResetMigration.indexOf("revoke all on function public.cleanup_verifier_relationship_artifacts()"),
    );
    const cleanupOrder = [
      "delete from public.homework_completion_notification_events event",
      "delete from public.in_app_notifications inbox",
      "delete from public.case_session_meetings meeting",
      "delete from public.assessment_responses response",
      "delete from public.assessment_attempts attempt",
      "delete from public.assessment_participant_assignments participant_assignment",
      "delete from public.assessment_case_schedules schedule",
      "delete from public.homework_answers answer",
      "delete from public.homework_participant_progress progress",
      "delete from public.homework_audit_events event",
      "delete from public.case_sessions session_row",
      "delete from public.homework_assignment_revisions revision",
      "delete from public.homework_assignments assignment",
      "delete from public.counseling_cases where id = any(case_ids)",
    ].map((fragment) => verifierCleanupMigration.indexOf(fragment));
    expect(cleanupOrder.every((index) => index >= 0)).toBe(true);
    expect(cleanupOrder).toEqual([...cleanupOrder].sort((left, right) => left - right));
    expect(homeworkNotificationResetMigration).toContain("and notification.counseling_case_id = case_id");
    expect(homeworkNotificationResetMigration).toContain("event.homework_assignment_id = assignment.id");
    expect(homeworkNotificationResetMigration).toContain("assignment.counseling_case_id = case_id");
    expect(homeworkNotificationResetMigration).not.toMatch(/drop\s+constraint|on\s+delete\s+cascade/i);
    expect(resetRuntimeVerifier).toContain("Verifier cleanup fixture lacks a read completion notice");
    expect(resetRuntimeVerifier).toContain("Verifier cleanup fixture lacks an unread completion notice");
    expect(resetRuntimeVerifier).toContain("Verifier cleanup retained a synthetic Homework assignment");
    expect(resetRuntimeVerifier).toContain("Verifier cleanup changed unrelated notification records");
    expect(resetRuntimeVerifier).toContain("Verifier cleanup did not send exactly one private invalidation");
  });

  it("prepares rollback assertions for read and unread cleanup, unrelated records, recipient topics, denial, and injected rollback", () => {
    expect(resetRuntimeVerifier.trimEnd().endsWith("rollback;")).toBe(true);
    expect(resetRuntimeVerifier).toContain("Reset fixture did not contain a read completion notice");
    expect(resetRuntimeVerifier).toContain("Reset fixture did not contain an unread completion notice");
    expect(resetRuntimeVerifier).toContain("Successful reset retained a read or unread selected-case completion notice");
    expect(resetRuntimeVerifier).toContain("Reset changed notification history belonging to another case");
    expect(resetRuntimeVerifier).toContain("Failed reset emitted a recipient Realtime signal despite rolling back");
    expect(resetRuntimeVerifier).toContain("Reset did not signal every affected recipient exactly once");
    expect(resetRuntimeVerifier).toContain("Affected recipient could read another recipient private Realtime topic");
    expect(resetRuntimeVerifier).toContain("Non-Super Admin reset was not rejected");
    expect(resetRuntimeVerifier).toContain("Synthetic DEV reset rollback verification failure");
  });
});
