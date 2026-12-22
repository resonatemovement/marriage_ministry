import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261222195800_allow_campus_lead_intake_invites.sql", "utf8");
const runtime = readFileSync("supabase/tests/intake_invite_campus_authorization.runtime.sql", "utf8");

describe("Campus Lead Intake invitation authorization migration", () => {
  it("uses canonical campus authorization and prevents View As writes", () => {
    expect(migration).toContain("private.current_user_can_manage_intake(target_request_id)");
    expect(migration).toContain("perform public.assert_view_as_writes_allowed()");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("revoke execute on function public.invite_intake_request(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.invite_intake_request(uuid) to authenticated");
  });

  it("preserves locking, status and duplicate safeguards, delivery handoff records and audit history", () => {
    expect(migration).toContain("for update");
    expect(migration).toContain("current_request.status <> 'under_review'");
    expect(migration).toContain("current_request.invited_group_id is not null");
    expect(migration).toContain("from auth.users");
    expect(migration).toContain("from public.invitations");
    expect(migration).toContain("insert into public.intake_request_status_history");
    expect(migration).toContain("insert into public.audit_events");
    expect(migration).toContain("created', true");
  });

  it("executes a rollback-only installed-RPC role and invitation contract", () => {
    expect(runtime.startsWith("-- Run after 20261222195800_allow_campus_lead_intake_invites.sql is installed.")).toBe(true);
    expect(runtime).toContain("begin;");
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
    expect(runtime).toContain("has_function_privilege('authenticated'");
    expect(runtime).toContain("has_function_privilege('anon'");
    expect(runtime).toContain("set local role authenticated");
    expect(runtime).toContain("set local role anon");
    expect(runtime).toContain("Campus Lead same-campus success");
    expect(runtime).toContain("Campus Lead cross-campus denial");
    expect(runtime).toContain("idempotent repeat returns same two invitations");
    expect(runtime).toContain("View As denial");
  });
});
