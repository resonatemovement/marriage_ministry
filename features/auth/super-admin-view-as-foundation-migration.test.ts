import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261206053333_super_admin_view_as_security_foundation.sql", import.meta.url),
  "utf8",
);

describe("Super Admin View as User Stage 1 migration contract", () => {
  it("stores only the actor, subject, eligible workspace, lifecycle timestamps, and terminal state privately", () => {
    expect(migration).toContain("create table private.super_admin_view_sessions");
    expect(migration).toContain("actor_profile_id uuid not null");
    expect(migration).toContain("subject_profile_id uuid not null");
    expect(migration).toContain("workspace in ('couple', 'counselor', 'coach', 'campus_lead')");
    expect(migration).toContain("created_at timestamptz not null");
    expect(migration).toContain("last_activity_at timestamptz not null");
    expect(migration).toContain("absolute_expires_at = created_at + interval '60 minutes'");
    expect(migration).toContain("expires_at <= last_activity_at + interval '20 minutes'");
    expect(migration).toContain("status in ('active', 'exited', 'expired', 'invalidated')");
    expect(migration).toContain("super_admin_view_one_active_session_per_actor_idx");
    expect(migration).toContain("where status = 'active'");
    expect(migration).toContain("pg_advisory_xact_lock");
  });

  it("revalidates active profile and exact selected workspace without elevating multi-role subjects", () => {
    const actorEligibility = migration.slice(
      migration.indexOf("create function private.view_as_actor_is_eligible"),
      migration.indexOf("create function private.view_as_subject_holds_workspace"),
    );
    const subjectEligibility = migration.slice(
      migration.indexOf("create function private.view_as_subject_holds_workspace"),
      migration.indexOf("create function private.record_view_as_audit_event"),
    );

    expect(actorEligibility).toContain("profile.status = 'active'");
    expect(actorEligibility).toContain("role_row.role = 'super_admin'::public.app_role");
    expect(subjectEligibility).toContain("profile.status = 'active'");
    expect(subjectEligibility).toContain("role_row.role::text = target_workspace");
    expect(subjectEligibility).toContain("target_workspace in ('couple', 'counselor', 'coach', 'campus_lead')");
    expect(subjectEligibility).not.toContain("'admin'");
    expect(subjectEligibility).not.toContain("'super_admin'");
  });

  it("checks the real actor, subject, workspace, and single-active-session invariant before insertion", () => {
    const start = migration.slice(
      migration.indexOf("create function private.start_view_as_session"),
      migration.indexOf("create function private.validate_view_as_session"),
    );

    expect(start).toContain("actor_id uuid := (select auth.uid())");
    expect(start).toContain("private.view_as_actor_is_eligible(actor_id)");
    expect(start).toContain("target_workspace is null");
    expect(start).toContain("private.view_as_subject_holds_workspace(target_subject_id, target_workspace)");
    expect(start).toContain("safe_workspace text := case");
    expect(start).toContain("else null");
    expect(start).toContain("'start_denied', actor_id, target_subject_id, null, safe_workspace, 'not_super_admin'");
    expect(start).toContain("'start_denied', actor_id, target_subject_id, null, safe_workspace, 'invalid_workspace'");
    expect(start).toContain("pg_advisory_xact_lock");
    expect(start).toContain("current_time_value := clock_timestamp()");
    expect(start).toContain("'active_session_exists'");
    expect(start).toContain("insert into private.super_admin_view_sessions");
  });

  it("expires on server activity checks, supports actor-owned exit, and invalidates when eligibility is lost", () => {
    const validation = migration.slice(
      migration.indexOf("create function private.validate_view_as_session"),
      migration.indexOf("create function private.exit_view_as_session"),
    );
    const exit = migration.slice(
      migration.indexOf("create function private.exit_view_as_session"),
      migration.indexOf("create function private.invalidate_view_as_sessions_for_profile"),
    );

    expect(validation).toContain("actor_profile_id = actor_id");
    expect(validation).toContain("absolute_expires_at <= current_time_value");
    expect(validation).toContain("expires_at <= current_time_value");
    expect(validation).toContain("current_time_value := clock_timestamp()");
    expect(validation).toContain("expires_at = least(current_time_value + interval '20 minutes', absolute_expires_at)");
    expect(validation).toContain("status = case when terminal_reason like '%timeout' then 'expired' else 'invalidated' end");
    expect(exit).toContain("actor_profile_id = actor_id");
    expect(exit).toContain("status = 'exited'");
    expect(exit).toContain("absolute_expires_at <= current_time_value");
    expect(exit).toContain("expires_at <= current_time_value");
    expect(exit).toContain("status = 'expired'");
    expect(migration).toContain("invalidate_view_as_sessions_after_profile_status_change");
    expect(migration).toContain("invalidate_view_as_sessions_after_role_delete");
    expect(migration).toContain("private.invalidate_view_as_sessions_for_profile");
  });

  it("keeps the audit projection content-free, Super-Admin-only, and eligible for opportunistic 180-day pruning", () => {
    expect(migration).toContain("create table private.super_admin_view_audit_events");
    expect(migration).toContain("'session_started', 'session_exited', 'session_expired', 'session_invalidated'");
    expect(migration).toContain("'start_denied', 'access_denied', 'sensitive_resource_viewed'");
    expect(migration).toContain("private.current_user_has_role(array['super_admin']::public.app_role[])");
    expect(migration).toContain("occurred_at < clock_timestamp() - interval '180 days'");
    expect(migration).not.toMatch(/answers|response_content|document_content|counseling_notes/i);
    expect(migration).not.toMatch(/details\s+jsonb/i);
  });

  it("does not expose session activation or private records to browser/server application roles", () => {
    expect(migration).toContain("alter table private.super_admin_view_sessions force row level security");
    expect(migration).toContain("alter table private.super_admin_view_audit_events force row level security");
    expect(migration).toContain("revoke all on table private.super_admin_view_sessions from public, anon, authenticated, service_role");
    expect(migration).toContain("revoke all on table private.super_admin_view_audit_events from public, anon, authenticated, service_role");

    for (const signature of [
      "view_as_actor_is_eligible(uuid)",
      "view_as_subject_holds_workspace(uuid, text)",
      "record_view_as_audit_event(text, uuid, uuid, uuid, text, text, text, uuid)",
      "start_view_as_session(uuid, text)",
      "validate_view_as_session(uuid)",
      "exit_view_as_session(uuid)",
      "invalidate_view_as_sessions_for_profile(uuid)",
      "invalidate_view_as_sessions_after_profile_change()",
      "invalidate_view_as_sessions_after_role_change()",
    ]) {
      expect(migration).toContain(
        `revoke all on function private.${signature} from public, anon, authenticated, service_role`,
      );
    }

    expect(migration).not.toMatch(/grant\s+execute\s+on\s+function\s+private\.(start|validate|exit)_view_as_session/i);

    const disabledGate = migration.slice(
      migration.indexOf("create function public.request_view_as_session"),
      migration.indexOf("revoke all on function public.request_view_as_session"),
    );
    expect(disabledGate).toContain("'stage1_disabled'");
    expect(disabledGate).toContain("'not_available'");
    expect(disabledGate).not.toContain("private.start_view_as_session(");
    expect(migration).toContain("grant execute on function public.request_view_as_session(uuid, text) to authenticated");
    expect(migration).toContain("revoke all on function public.request_view_as_session(uuid, text) from public, anon, service_role");
  });

  it("does not alter existing counseling records, authorization policies, or application sessions", () => {
    expect(migration).not.toMatch(/insert\s+into\s+public\./i);
    expect(migration).not.toMatch(/update\s+public\.|delete\s+from\s+public\./i);
    expect(migration).not.toMatch(/create\s+policy\s+.*on\s+public\./i);
    expect(migration).not.toMatch(/drop\s+policy|alter\s+policy/i);
  });
});
