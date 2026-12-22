import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261207022325_intake_notification_resend.sql", "utf8").toLowerCase();
const forwardMigration = readFileSync("supabase/migrations/20261207060454_fix_intake_notification_resend_variable_ambiguity.sql", "utf8").toLowerCase();
const viewAsMigration = readFileSync("supabase/migrations/20261222230020_protect_intake_notification_resend_from_view_as.sql", "utf8").toLowerCase();
const runtimeContract = readFileSync("supabase/tests/intake_notification_resend_view_as.runtime.sql", "utf8").toLowerCase();

describe("Intake email resend migration contract", () => {
  it("uses a private actor-authorized claim helper behind an authenticated invoker RPC", () => {
    expect(migration).toContain("create or replace function private.claim_intake_notification_resend(");
    expect(migration).toContain("security definer\nset search_path = ''");
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain("private.current_user_can_manage_intake(target_request_id)");
    expect(migration).toContain("create or replace function public.claim_intake_notification_resend(");
    expect(migration).toContain("security invoker");
    expect(migration).toContain("from public, anon, service_role");
    expect(migration).toContain("to authenticated");
  });

  it("resolves recipient addresses from saved people or currently eligible staff and serializes retries", () => {
    expect(migration).toContain("public.intake_request_people person");
    expect(migration).toContain("public.profiles profile");
    expect(migration).toContain("profile.status = 'active'");
    expect(migration).toContain("public.profile_roles role");
    expect(migration).toContain("public.campus_lead_assignments scope");
    expect(migration).toContain("scope.campus_id = request_row.campus_id");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("previous_delivery.status = 'pending'");
    expect(migration).toContain("interval '30 seconds'");
    expect(migration).toContain("resend_of_delivery_id");
    expect(migration).toContain("delivery_key");
    expect(migration).toContain("insert into public.notification_deliveries");
    const claimBody = migration.slice(migration.indexOf("create or replace function private.claim_intake_notification_resend"), migration.indexOf("revoke all on function private.claim_intake_notification_resend"));
    expect(claimBody).not.toMatch(/update\s+public\.notification_deliveries/i);
  });

  it("adds a service-only, recipient-correlated webhook path without replacing meeting tracking", () => {
    expect(migration).toContain("create or replace function public.record_intake_notification_webhook(");
    expect(migration).toContain("delivery.related_entity_type = 'intake_request'");
    expect(migration).toContain("delivery.recipient_email = pg_catalog.lower(pg_catalog.btrim(target_provider_recipient))");
    expect(migration).toContain("on conflict (provider_event_id) do nothing");
    expect(migration).toContain("grant execute on function public.record_intake_notification_webhook");
    expect(migration).toContain("to service_role");
    expect(migration).not.toContain("record_meeting_notification_webhook");
  });

  it("uses PostgreSQL's special GREATEST expression without schema-qualifying it as a function", () => {
    expect(migration).toContain("last_provider_event_at = greatest(coalesce(last_provider_event_at, event_time), event_time)");
    expect(migration).not.toContain("pg_catalog.greatest(");
  });

  it("replaces only the existing claim helper while retaining its signature and security configuration", () => {
    expect(forwardMigration.match(/create or replace function/g)).toHaveLength(1);
    expect(forwardMigration).toContain("create or replace function private.claim_intake_notification_resend(");
    expect(forwardMigration).toContain("target_request_id uuid,");
    expect(forwardMigration).toContain("target_recipient_kind text,");
    expect(forwardMigration).toContain("target_staff_profile_id uuid default null");
    expect(forwardMigration).toContain("security definer\nset search_path = ''");
    expect(forwardMigration).not.toMatch(/^\s*(grant|revoke|alter|drop)\s/m);
  });

  it("prefixes every PL/pgSQL local and qualifies colliding delivery columns", () => {
    const declarationBlock = forwardMigration.match(/declare([\s\S]*?)begin/);
    expect(declarationBlock).not.toBeNull();
    const variables = [...declarationBlock![1].matchAll(/^\s*([a-z_][a-z_0-9]*)\s+(?:uuid|text|integer|public\.)/gm)].map((match) => match[1]);
    expect(variables.length).toBeGreaterThan(0);
    expect(variables.every((name) => name.startsWith("v_"))).toBe(true);

    expect(forwardMigration).toContain("delivery.template_key = v_template_key");
    expect(forwardMigration).toContain("delivery.recipient_profile_id = v_recipient_profile_id");
    expect(forwardMigration).toContain("delivery.recipient_email = v_recipient_email");
    expect(forwardMigration).toContain("into v_next_attempt");
    expect(forwardMigration).toContain("returning inserted_delivery.id into v_new_delivery_id");
    expect(forwardMigration).not.toMatch(/delivery\.(?:template_key|recipient_profile_id|recipient_email|attempt_number)\s*=\s*(?:template_key|recipient_profile_id|recipient_email|next_attempt)\b/);
  });

  it("adds the established View As guard to the private claim without changing recipient or retry rules", () => {
    expect(viewAsMigration.match(/create or replace function/g)).toHaveLength(1);
    expect(viewAsMigration).toContain("create or replace function private.claim_intake_notification_resend(");
    expect(viewAsMigration).toContain("if v_actor is null or not private.current_user_can_manage_intake(target_request_id) then");
    expect(viewAsMigration).toContain("perform public.assert_view_as_writes_allowed();");
    expect(viewAsMigration.indexOf("perform public.assert_view_as_writes_allowed();")).toBeLessThan(viewAsMigration.indexOf("insert into public.notification_deliveries"));
    expect(viewAsMigration).toContain("pg_advisory_xact_lock");
    expect(viewAsMigration).toContain("delivery.created_at > pg_catalog.now() - interval '30 seconds'");
    expect(viewAsMigration).toContain("target_recipient_kind = 'staff'");
    expect(viewAsMigration).toContain("v_request.campus_id");
    expect(viewAsMigration).not.toContain("create policy");
    expect(viewAsMigration).not.toContain("grant execute");
  });

  it("prepares rollback-only authenticated resend authorization coverage", () => {
    expect(runtimeContract.trimStart().startsWith("-- rollback-only")).toBe(true);
    expect(runtimeContract).toContain("set local role authenticated");
    expect(runtimeContract).toContain("set local role anon");
    expect(runtimeContract).toContain("fixture.admin_id");
    expect(runtimeContract).toContain("fixture.campus_lead_id");
    expect(runtimeContract).toContain("fixture.cross_campus_request_id");
    expect(runtimeContract).toContain("fixture.super_admin_id");
    expect(runtimeContract).toContain("application changes are disabled while viewing as another user");
    expect(runtimeContract).toContain("admin duplicate/cooldown claim was not suppressed");
    expect(runtimeContract).toContain("super admin staff notification claim failed");
    expect(runtimeContract).toContain("view as receipt claim was not blocked");
    expect(runtimeContract).toContain("view as staff claim was not blocked");
    expect(runtimeContract).toContain("fixture.request_deliveries_before+3");
    expect(runtimeContract).toContain("rollback;");
    expect(runtimeContract).not.toContain("provider.send");
  });
});
