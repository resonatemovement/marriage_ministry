import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261217120000_manual_onboarding_reminder_deliveries.sql", "utf8");

describe("manual onboarding reminder database contract", () => {
  it("uses profile identity and preserves the automated Intake delivery table", () => {
    expect(sql).toContain("profile_id uuid not null references public.profiles(id)");
    expect(sql).toContain("manual_onboarding_reminder_one_open_per_profile");
    expect(sql).not.toContain("alter table public.onboarding_reminder_deliveries");
  });

  it("enforces authorization, shared cooldown, completion cancellation, and status history", () => {
    expect(sql).toContain("private.can_manage_onboarding_recovery(target)");
    expect(sql).toContain("from public.onboarding_reminder_deliveries where recipient_profile_id = target_profile_id");
    expect(sql).toContain("interval '24 hours'");
    expect(sql).toContain("state='skipped',finished_at=clock_timestamp(),error_category='onboarding_complete'");
    expect(sql).toContain("select max(sent_at)");
    expect(sql).toContain("d.recipient_email=any(allowed_recipients)");
  });
});
