import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261229190000_bind_view_as_sessions_to_auth_sessions.sql", "utf8");
const runtimeContract = readFileSync("supabase/tests/view_as_session_lifecycle.runtime.sql", "utf8");

describe("View As session lifecycle migration", () => {
  it("binds active sessions and uniqueness to the authenticated Supabase session", () => {
    expect(migration).toContain("add column actor_auth_session_id uuid");
    expect(migration).toContain("actor_auth_session_id = auth_session_id");
    expect(migration).toContain("on private.super_admin_view_sessions (actor_profile_id, actor_auth_session_id)");
    expect(migration).toContain("where status = 'active'");
    expect(migration).toContain("session_row.actor_auth_session_id = auth_session_id");
  });

  it("extends audit constraints for session binding and switch lifecycle outcomes", () => {
    expect(migration).toContain("drop constraint super_admin_view_audit_events_result_code_check");
    expect(migration).toContain("'auth_session_binding_required', 'user_switch'");
  });

  it("enables validated start and same-session replacement without accepting client actor identity", () => {
    expect(migration).toContain("return private.start_view_as_session(target_subject_id, target_workspace)");
    expect(migration).toContain("private.view_as_actor_is_eligible(actor_id)");
    expect(migration).toContain("private.view_as_subject_holds_workspace(target_subject_id, safe_workspace)");
    expect(migration).toContain("user_switch");
    expect(migration).toContain("session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid");
    expect(migration).not.toMatch(/request_view_as_session\([^)]*actor_profile_id|request_view_as_session\([^)]*subject_profile_id/i);
  });

  it("exposes only authenticated start/end wrappers and preserves private lifecycle helpers", () => {
    expect(migration).toContain("create function public.end_current_view_as_session()");
    expect(migration).toContain("grant execute on function public.request_view_as_session(uuid, text) to authenticated");
    expect(migration).toContain("grant execute on function public.end_current_view_as_session() to authenticated");
    expect(migration).toContain("revoke all on function private.start_view_as_session(uuid, text) from public, anon, authenticated, service_role");
    expect(migration).toContain("revoke all on function private.exit_view_as_session(uuid) from public, anon, authenticated, service_role");
    expect(migration).toContain("end_current_view_as_session() from public, anon, service_role");
  });

  it("covers lifecycle, expiry, failure, role, and concurrent-session behavior in a rollback-only contract", () => {
    expect(runtimeContract.trim().toLowerCase().startsWith("-- rollback-only")).toBe(true);
    expect(runtimeContract.trim().toLowerCase().endsWith("rollback;")).toBe(true);
    for (const coverage of [
      "request_view_as_session",
      "end_current_view_as_session",
      "session_id",
      "user_switch",
      "Expired database View As context",
      "Mismatched Auth session",
      "Unauthorized non-Super-Admin",
      "Start without an Auth session ID",
    ]) expect(runtimeContract).toContain(coverage);
  });
});
