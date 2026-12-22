import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { SettingsSectionNavigation } from "./settings-section-navigation";

describe("Settings page navigation layout", () => {
  it("keeps every existing section and provides constrained and wide-screen navigation", () => {
    const page = readFileSync("app/settings/page.tsx", "utf8");
    const navigation = readFileSync("features/settings/settings-section-navigation.tsx", "utf8");
    const panels = ["reminder-settings.tsx", "intake-alert-settings.tsx", "email-previews.tsx", "campus-settings.tsx"]
      .map((file) => readFileSync(`features/settings/${file}`, "utf8"));
    expect(page).toContain("<ReminderSettings initialSettings={reminderSettings}");
    expect(page).toContain("<IntakeAlertSettingsForm initialSettings={intakeAlertSettings}");
    expect(page).toContain("<CampusSettings initialCampuses={campuses}");
    expect(navigation).toContain('id: "settings-reminders"');
    expect(navigation).toContain('id: "settings-intake-alerts"');
    expect(navigation).toContain('id: "settings-campuses"');
    expect(page).toContain("xl:grid-cols-[13rem_minmax(0,1fr)]");
    expect(navigation).toContain("xl:hidden");
    expect(navigation).toContain("hidden self-start xl:block");
    expect(panels.every((source) => source.includes("<SettingsContentPanel"))).toBe(true);
    expect(navigation).not.toContain("xl:[&>div>section]:mt-0");
    expect(navigation).toContain("@/components/ui/select");
  });

  it("groups existing settings into Notifications and Workspace sections", () => {
    const markup = renderToStaticMarkup(createElement(SettingsSectionNavigation, null,
      createElement("section", { id: "reminders" }, "Reminder form"),
      createElement("section", { id: "alerts" }, "Alert form"),
      createElement("section", { id: "previews" }, "Email previews"),
      createElement("section", { id: "campuses" }, "Campus form"),
    ));
    expect(markup).toContain("Notifications");
    expect(markup).toContain("Reminders");
    expect(markup).toContain("Intake Alerts");
    expect(markup).toContain("Workspace");
    expect(markup).toContain("Campuses");
    expect(markup).toContain('aria-label="Settings sections"');
    expect(markup).toContain("Reminder form");
    expect(markup).toContain("Email previews");
    expect(markup).toContain('hidden="" aria-labelledby="settings-label-settings-intake-alerts"');
    expect(markup).toContain('hidden="" aria-labelledby="settings-label-settings-campuses"');
  });
});
