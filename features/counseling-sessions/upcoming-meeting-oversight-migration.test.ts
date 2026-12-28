import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261228203346_upcoming_meeting_oversight_projections.sql", "utf8");
const runtime = readFileSync("supabase/tests/upcoming_meeting_oversight.runtime.sql", "utf8");
const selector = readFileSync("features/counseling-sessions/meeting-selection.ts", "utf8");

describe("upcoming meeting oversight projections", () => {
  it("matches the shared selector's future, incomplete, not-cancelled rule and nearest ordering", () => {
    expect(selector).toContain("meeting.completedAt === null");
    expect(selector).toContain("!meeting.cancelledAt");
    expect(selector).toContain("startsAt >= now");
    expect(selector).toContain("Date.parse(left.startsAt) - Date.parse(right.startsAt)");
    expect(migration.match(/completed_at is null/g)?.length).toBeGreaterThanOrEqual(2);
    expect(migration.match(/cancelled_at is null/g)?.length).toBeGreaterThanOrEqual(2);
    expect(migration.match(/starts_at >= now\(\)/g)?.length).toBe(2);
    expect(migration).toContain("order by candidate.starts_at, candidate.id");
    expect(migration).toContain("order by meeting.starts_at, meeting.id");
  });

  it("preserves projection signatures, authorization, security mode, and authenticated grants", () => {
    expect(migration).toContain("public.get_counseling_oversight_progress(target_team_id uuid)");
    expect(migration).toContain("public.get_campus_lead_oversight_projection_v2(target_campus_id uuid)");
    expect(migration.match(/security definer/g)?.length).toBe(2);
    expect(migration.match(/set search_path = ''/g)?.length).toBe(2);
    expect(migration).toContain("private.current_user_has_role(array['campus_lead', 'admin', 'super_admin']::public.app_role[])");
    expect(migration).toContain("private.current_user_oversees_campus(target_campus_id)");
    expect(migration).toContain("revoke all on function public.get_counseling_oversight_progress(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_counseling_oversight_progress(uuid) to authenticated");
    expect(migration).toContain("revoke all on function public.get_campus_lead_oversight_projection_v2(uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_campus_lead_oversight_projection_v2(uuid) to authenticated");
  });

  it("prepares rollback-only authenticated runtime assertions without provider calls", () => {
    expect(runtime.trimEnd().endsWith("rollback;")).toBe(true);
    expect(runtime).toContain("set local role authenticated");
    expect(runtime).toContain("Campus Lead same-campus access succeeds and cross-campus access is denied");
    expect(runtime).toContain("No eligible meeting returns null in both projections");
    expect(runtime).toContain("Rescheduled meeting becomes eligible in both projections");
    expect(runtime).toContain("Unrelated projection fields changed");
    expect(runtime).not.toMatch(/resend\.emails\.send|fetch\(/i);
  });
});
