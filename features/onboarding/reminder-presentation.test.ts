import { describe, expect, it } from "vitest";

import { formatOnboardingReminderDateTime, onboardingReminderStateLabel } from "./reminder-presentation";

describe("onboarding reminder presentation", () => {
  it("uses human wording for queued reminders", () => {
    expect(onboardingReminderStateLabel("queued")).toBe("Reminder pending delivery");
    expect(onboardingReminderStateLabel("processing")).toBe("Reminder processing");
  });

  it("formats availability with the counseling date and time convention", () => {
    expect(formatOnboardingReminderDateTime("2026-10-13T16:17:00.000Z")).toBe("Oct 13, 2026, 9:17 AM");
  });
});
