import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("reminder scheduler provisioning", () => {
  it("keeps environment-specific HTTP jobs out of schema migrations", () => {
    const meetingMigration = read("supabase/migrations/20261016100000_schedule_meeting_reminders.sql");
    const onboardingMigration = read("supabase/migrations/20261105140000_schedule_onboarding_reminders.sql");

    expect(meetingMigration).toContain("create extension if not exists pg_cron");
    expect(meetingMigration).not.toMatch(/cron\.(?:schedule|unschedule)/i);
    expect(onboardingMigration).toContain("select 1");
    expect(onboardingMigration).not.toMatch(/marriage-ministry-dev\.vercel\.app|cron\.(?:schedule|unschedule)/i);
  });

  it("provisions both jobs only from configured Vault values and sends the database project ref", () => {
    const provisioning = read("supabase/ops/provision_reminder_schedulers.sql");

    expect(provisioning).toContain("meeting_reminder_endpoint_url");
    expect(provisioning).toContain("meeting_reminder_cron_secret");
    expect(provisioning).toContain("meeting_reminder_project_ref");
    expect(provisioning).toContain("meeting-reminders-hourly");
    expect(provisioning).toContain("onboarding-reminders-hourly");
    expect(provisioning).toContain("X-Supabase-Project-Ref");
    expect(provisioning).toContain("Non-DEV project cannot target the DEV reminder host");
    expect(provisioning).not.toMatch(/decrypted_secret\s+as\s+\w+/i);
  });
});
