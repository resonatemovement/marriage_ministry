import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261208215046_super_admin_view_as_private_reads.sql", "utf8");
const roleHelper = readFileSync("supabase/migrations/20260818090100_authorization_assignment_and_storage.sql", "utf8");

describe("View as User private read policies", () => {
  it("adds only Super Admin SELECT policies and preserves original owner policies", () => {
    expect(migration).toContain("on public.in_app_notifications for select to authenticated");
    expect(migration).toContain("on public.assessment_responses for select to authenticated");
    expect(migration.match(/private\.current_user_has_role\(array\['super_admin'\]/g)).toHaveLength(2);
    expect(migration).not.toMatch(/\b(insert|update|delete|grant|revoke|execute)\b/i);
    expect(readFileSync("supabase/migrations/20261028100000_homework_reopen_and_in_app_notifications.sql", "utf8"))
      .toContain("create policy in_app_notifications_recipient_read");
    expect(readFileSync("supabase/migrations/20261029130000_assessments_database_foundation.sql", "utf8"))
      .toContain("create policy assessment_responses_owner_read");
  });

  it("relies on the existing active-profile role helper with hardened search_path", () => {
    expect(roleHelper).toContain("language sql stable security definer set search_path = ''");
    expect(roleHelper).toContain("select (select private.current_user_is_active()) and exists (");
    expect(roleHelper).toContain("role = any (allowed_roles)");
  });

  it("scopes application reads to the selected recipient and participant attempts", () => {
    const notifications = readFileSync("features/notifications/in-app-queries.ts", "utf8");
    const assessments = readFileSync("features/assessments/couple-queries.ts", "utf8");
    expect(notifications).toContain('request.effectiveIdentity.id !== recipientProfileId');
    expect(notifications).toContain('rpc("list_in_app_notification_page", {');
    expect(notifications).toContain('target_profile_id: recipientProfileId');
    expect(assessments).toContain('.in("attempt_id", attemptIds).eq("profile_id", profileId)');
    expect(assessments).toContain('.eq("counseling_case_id", caseId)');
  });
});
