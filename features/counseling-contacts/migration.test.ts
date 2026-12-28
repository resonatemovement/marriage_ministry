import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261007100000_counseling_contact_drilldowns.sql", "utf8");
const tightenedMigration = readFileSync("supabase/migrations/20261007101000_tighten_couple_contact_counselor.sql", "utf8");
const coupleWorkspaceMigration = readFileSync("supabase/migrations/20261229100000_couple_workspace_counselor_realtime_and_member_order.sql", "utf8");

describe("Counseling contact drill-down authorization migration", () => {
  it("uses case-aware security-definer contact projections instead of broad table policies", () => {
    expect(migration).toContain("get_counseling_contact_group");
    expect(migration).toContain("security definer set search_path = ''");
    expect(migration).toContain("private.current_user_can_manage_counseling_case(counseling_case.id)");
    expect(migration).toContain("assignment.assignment_type = 'counselor'");
    expect(migration).toContain("couple_group_id = target_group_id");
    expect(migration).toContain("revoke all on function");
    expect(migration).toContain("grant execute");
    expect(migration).not.toContain("create policy profiles_");
    expect(migration).not.toContain("create policy groups_");
    expect(tightenedMigration).toContain("order by assignment.started_at desc");
    expect(tightenedMigration).toContain("target_group_id = (");
  });

  it("adds stored member order to the existing authorized contact projection and publishes only assignment invalidations", () => {
    expect(coupleWorkspaceMigration).toContain("drop function public.get_counseling_contact_group(uuid, uuid)");
    expect(coupleWorkspaceMigration).toContain("member_position integer");
    expect(coupleWorkspaceMigration).toContain("membership.member_position,");
    expect(coupleWorkspaceMigration).toContain("order by membership.member_position nulls last");
    expect(coupleWorkspaceMigration).toContain("gender text, case_status text");
    expect(coupleWorkspaceMigration).toContain("profile.gender, permitted_group.case_status");
    expect(coupleWorkspaceMigration).toContain("security definer set search_path = ''");
    expect(coupleWorkspaceMigration).toContain("revoke all on function public.get_counseling_contact_group(uuid, uuid) from public, anon");
    expect(coupleWorkspaceMigration).toContain("grant execute on function public.get_counseling_contact_group(uuid, uuid) to authenticated");
    expect(coupleWorkspaceMigration).toContain("alter publication supabase_realtime add table public.case_assignments");
    expect(coupleWorkspaceMigration).not.toContain("create policy");
    expect(coupleWorkspaceMigration).not.toMatch(/(?:insert|update|delete)\s+into?\s+public\.(case_assignments|groups|group_members)/i);
  });
});
