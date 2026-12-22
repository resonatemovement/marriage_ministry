import { Settings } from "lucide-react";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { requireOneOfRoles, requireWorkspace } from "@/lib/auth/session";
import { getWorkspaceDefinition } from "@/lib/workspaces";

import { CampusSettings } from "@/features/settings/campus-settings";
import { getCampusList } from "@/features/settings/campus-queries";
import { ReminderSettings } from "@/features/settings/reminder-settings";
import { getReminderSettings } from "@/features/settings/reminder-settings-queries";
import { IntakeAlertSettingsForm } from "@/features/settings/intake-alert-settings";
import { getIntakeAlertSettings } from "@/features/settings/intake-alert-settings-queries";
import { SettingsSectionNavigation } from "@/features/settings/settings-section-navigation";
import { getEmailPreviewCatalog } from "@/features/settings/email-preview-catalog";
import { EmailPreviews } from "@/features/settings/email-previews";

import { PageContainer } from "@/components/layout/page-container";

export default async function SettingsPage() {
  const identity = await requireWorkspace("admin", "/settings");
  await requireOneOfRoles(["admin", "super_admin"], "/settings");
  const [campuses, reminderSettings, intakeAlertSettings] = await Promise.all([getCampusList(), getReminderSettings(), getIntakeAlertSettings()]);
  const emailPreviews = getEmailPreviewCatalog();
  return <WorkspaceShell workspace="admin" activeHref="/settings" identity={identity}>
    <PageContainer className="max-w-6xl">
      <div className="flex items-start gap-4">
        <div className="grid size-12 place-items-center rounded-lg bg-sidebar-accent text-sidebar-active"><Settings className="size-6" aria-hidden="true" /></div>
        <div><p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{getWorkspaceDefinition("admin").label}</p><h1 className="font-heading mt-1 text-3xl font-bold text-text-primary">Settings</h1><p className="mt-2 text-sm text-text-muted">Manage global configuration and workspace lookups used across Resonate.</p></div>
      </div>
      <div className="mt-7 grid min-w-0 gap-5 xl:grid-cols-[13rem_minmax(0,1fr)]">
        <SettingsSectionNavigation>
          <ReminderSettings initialSettings={reminderSettings} />
          <IntakeAlertSettingsForm initialSettings={intakeAlertSettings} />
          <EmailPreviews previews={emailPreviews} />
          <CampusSettings initialCampuses={campuses} />
        </SettingsSectionNavigation>
      </div>
    </PageContainer>
  </WorkspaceShell>;
}
