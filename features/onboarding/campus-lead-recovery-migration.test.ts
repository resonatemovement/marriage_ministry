import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261217110000_campus_lead_onboarding_recovery.sql", "utf8");

describe("Campus Lead onboarding recovery authorization", () => {
  it("limits Campus Lead recovery to incomplete same-campus operational profiles", () => {
    expect(sql).toContain("private.current_user_oversees_campus(target_profile.campus_id)");
    expect(sql).toContain("target_profile.status = 'onboarding'");
    expect(sql).toContain("target_profile.onboarding_completed_at is null");
    expect(sql).toContain("r.role in ('couple','coach','counselor')");
    expect(sql).toContain("r.role in ('admin','super_admin','campus_lead','author')");
    expect(sql).toContain("target_campus_id is distinct from profile.campus_id");
  });

  it("checks the target in every recovery RPC and preserves authenticated grants", () => {
    expect(sql.match(/if not private\.can_manage_onboarding_recovery\(profile\)/g)).toHaveLength(5);
    expect(sql).toContain("private.onboarding_completion_missing_requirements(profile)");
    expect(sql).toContain("grant execute on function public.admin_assert_incomplete_profile(uuid)");
  });
});
