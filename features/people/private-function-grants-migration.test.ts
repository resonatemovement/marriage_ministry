import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../../supabase/migrations/20261230100000_harden_private_function_execute_grants.sql", import.meta.url), "utf8");

describe("private function execution hardening migration", () => {
  it("removes PUBLIC and anon execution from the seven exact private signatures", () => {
    const signatures = [
      "private.case_session_homework_complete(uuid, uuid)",
      "private.current_user_can_manage_homework_assignment_revision(uuid)",
      "private.current_user_can_read_homework_assignment_revision(uuid)",
      "private.reject_acceptance_during_invitation_edit()",
      "private.reject_retired_campus_lead_counselor_assignment()",
      "private.set_staff_invitation_position()",
      "private.validate_campus_lead_counselor_assignment()",
    ];
    for (const signature of signatures) {
      expect(migration).toContain(`revoke execute on function ${signature} from public;`);
      expect(migration).toContain(`revoke execute on function ${signature} from anon;`);
    }
  });

  it("retains authenticated execution only for the two Homework RLS helpers", () => {
    expect(migration).toContain("grant execute on function private.current_user_can_manage_homework_assignment_revision(uuid) to authenticated;");
    expect(migration).toContain("grant execute on function private.current_user_can_read_homework_assignment_revision(uuid) to authenticated;");
    expect(migration).not.toContain("grant execute on function private.case_session_homework_complete");
  });
});
