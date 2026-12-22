import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const sql = readFileSync("supabase/migrations/20261218234457_personalized_welcome_preferences.sql", "utf8");
describe("welcome preference migration access", () => {
  it("stores dismissal per profile and restricts writes to a signed-in completed user", () => {
    expect(sql).toContain("profile_id uuid primary key references public.profiles(id)");
    expect(sql).toContain("profile_id = (select auth.uid())");
    expect(sql).toContain("p.onboarding_completed_at is not null");
    expect(sql).toContain("revoke all on public.user_experience_preferences from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.dismiss_first_login_welcome() to authenticated");
  });
});
