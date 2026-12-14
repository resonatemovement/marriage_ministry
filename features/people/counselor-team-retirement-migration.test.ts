import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../supabase/migrations/20261209175213_counselor_team_retirement.sql", import.meta.url), "utf8");
const lockOrderSql = readFileSync(new URL("../../supabase/migrations/20261210162750_counselor_team_retirement_lock_order.sql", import.meta.url), "utf8");

describe("Counselor team retirement migration contract", () => {
  it("provides a Super Admin-only transactional non-destructive retirement RPC", () => {
    expect(sql).toContain("retire_counselor_team(target_group_id uuid)");
    expect(sql).toContain("private.current_user_has_role(array['super_admin']");
    expect(sql).toContain("for update");
    expect(sql).toContain("target.group_type <> 'counselor_team'");
    expect(sql).toContain("update public.groups set active = false");
    expect(sql).toContain("update public.group_members set ended_at");
    expect(sql).toContain("team.retired");
    expect(sql).not.toMatch(/delete\s+from\s+public\.(groups|group_members|case_assignments)/i);
  });

  it("blocks active dependencies and guards concurrent membership/assignment writes", () => {
    expect(sql).toContain("active case assignments");
    expect(sql).toContain("pending invitations");
    expect(sql).toContain("pending notification workflows");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("guard_active_counselor_membership");
    expect(sql).toContain("guard_active_counselor_assignment");
    expect(sql).toContain("Retired Counselor teams cannot receive memberships or assignments");
  });

  it("uses separate trigger-record field branches in the corrective migration", () => {
    const fix = readFileSync(new URL("../../supabase/migrations/20261209175719_fix_counselor_team_retirement_trigger.sql", import.meta.url), "utf8");
    expect(fix).toContain("if tg_table_name = 'group_members' then");
    expect(fix).toContain("target_group := new.group_id");
    expect(fix).toContain("target_group := new.assigned_group_id");
    expect(fix).not.toContain("case when tg_table_name");
  });

  it("takes the shared advisory lock before the team row lock", () => {
    const advisoryLock = lockOrderSql.indexOf("perform pg_advisory_xact_lock");
    const rowLock = lockOrderSql.indexOf("select * into target from public.groups where id = target_group_id for update");
    const activeCheck = lockOrderSql.indexOf("if not target.active");

    expect(advisoryLock).toBeGreaterThanOrEqual(0);
    expect(rowLock).toBeGreaterThan(advisoryLock);
    expect(activeCheck).toBeGreaterThan(rowLock);
  });
});
