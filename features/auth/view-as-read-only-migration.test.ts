import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261206070949_super_admin_view_as_read_only_guard.sql", import.meta.url),
  "utf8",
);
const meetingActions = readFileSync(
  new URL("../counseling-sessions/actions.ts", import.meta.url),
  "utf8",
);
const photoHandoffRoute = readFileSync(
  new URL("../../app/api/onboarding/photo-handoff/[token]/route.ts", import.meta.url),
  "utf8",
);

describe("Stage 3A View as User read-only migration contract", () => {
  it("preserves activation disablement while rejecting self and administrative targets in trusted database paths", () => {
    const disabledStage1Gate = readFileSync(
      new URL("../../supabase/migrations/20261206053333_super_admin_view_as_security_foundation.sql", import.meta.url),
      "utf8",
    );
    expect(disabledStage1Gate).toContain("'stage1_disabled'");
    expect(disabledStage1Gate).toContain("return jsonb_build_object('ok', false, 'code', 'not_available')");

    expect(migration).toContain("target_subject_id = actor_id");
    expect(migration).toContain("privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)");
    expect(migration).toContain("profile.status = 'active'");
    expect(migration).toContain("role_row.role::text = target_workspace");
  });

  it("uses a request-bound database context and a fail-closed, narrowly granted write preflight", () => {
    expect(migration).toContain("create or replace function public.get_current_view_as_context()");
    expect(migration).toContain("'actorProfileId', session_row.actor_profile_id");
    expect(migration).toContain("'subjectProfileId', session_row.subject_profile_id");
    expect(migration).toContain("'readOnly', true");
    expect(migration).toContain("revoke all on function public.get_current_view_as_context() from public, anon, service_role");
    expect(migration).toContain("grant execute on function public.get_current_view_as_context() to authenticated");
    expect(migration).toContain("create or replace function public.assert_view_as_writes_allowed()");
    expect(migration).toContain("errcode = '42501'");
    expect(migration).toContain("revoke all on function public.assert_view_as_writes_allowed() from public, anon, service_role");
    expect(migration).toContain("grant execute on function public.assert_view_as_writes_allowed() to authenticated");
  });

  it("keeps write protection scoped to authenticated request-path preflights", () => {
    expect(migration).toContain("create or replace function public.assert_view_as_writes_allowed()");
    expect(migration).toContain("pg_advisory_xact_lock(pg_catalog.hashtext('view_as:' || actor_id::text))");
    expect(migration).toContain("Application changes are disabled while viewing as another user.");
    expect(migration).toContain("does not alter general table DML, RLS, or independent Super Admin operations");
    expect(migration).not.toMatch(/create\s+trigger|drop\s+trigger|reject_view_as_application_mutation|truncate on/i);
    expect(migration).not.toMatch(/create\s+policy|drop\s+policy|grant\s+(all|select|insert|update|delete|truncate)\s+on/i);
  });

  it("keeps private guard/context functions unavailable to application roles", () => {
    for (const signature of [
      "private.get_current_view_as_context()",
      "private.start_view_as_session(uuid, text)",
    ]) {
      expect(migration).toContain(`revoke all on function ${signature} from public, anon, authenticated, service_role`);
    }
    expect(migration).not.toContain("grant execute on function private.start_view_as_session");
    expect(migration).not.toContain("create or replace function public.request_view_as_session");
  });

  it("preflights the known user-initiated service-role email resend before its external side effect", () => {
    const resendAction = meetingActions.slice(
      meetingActions.indexOf("export async function resendMeetingNotification"),
      meetingActions.indexOf("export async function resetCounselingJourney"),
    );
    expect(resendAction).toContain("await assertViewAsWritesAllowed()");
    expect(resendAction.indexOf("await assertViewAsWritesAllowed()")).toBeLessThan(
      resendAction.indexOf("await resendMeetingEmail("),
    );
  });

  it("preflights the token-authorized service-role photo upload route", () => {
    expect(photoHandoffRoute).toContain("await assertViewAsWritesAllowed()");
    expect(photoHandoffRoute.indexOf("await assertViewAsWritesAllowed()")).toBeLessThan(
      photoHandoffRoute.indexOf("await uploadPhonePhoto("),
    );
  });
});
