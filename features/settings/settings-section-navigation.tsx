"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const groups = [
  { label: "Notifications", sections: [{ id: "settings-reminders", label: "Reminders" }, { id: "settings-intake-alerts", label: "Intake Alerts" }, { id: "settings-email-previews", label: "Email Previews" }] },
  { label: "Workspace", sections: [{ id: "settings-campuses", label: "Campuses" }] },
];

const sections = groups.flatMap(({ sections: items }) => items);
const sectionStorageKey = "admin-settings-section";
const defaultSection = groups[0].sections[0].id;

function subscribeToSection(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("settings-section-change", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("settings-section-change", listener);
  };
}

function getSavedSection() {
  const saved = window.localStorage.getItem(sectionStorageKey);
  return sections.some(({ id }) => id === saved) ? saved! : defaultSection;
}

export function SettingsSectionNavigation({ children }: { children: ReactNode[] }) {
  const activeSection = useSyncExternalStore(subscribeToSection, getSavedSection, () => defaultSection);

  function navigateToSection(id: string) {
    if (!sections.some((section) => section.id === id)) return;
    window.localStorage.setItem(sectionStorageKey, id);
    window.dispatchEvent(new Event("settings-section-change"));
  }

  return <>
    <div className="xl:hidden">
      <label htmlFor="settings-section-select" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-text-muted">Settings section</label>
      <Select value={activeSection} onValueChange={navigateToSection}>
        <SelectTrigger id="settings-section-select" aria-label="Settings section"><SelectValue /></SelectTrigger>
        <SelectContent>{sections.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <aside className="sticky top-6 hidden self-start xl:block">
      <nav aria-label="Settings sections" className="rounded-lg border border-border bg-surface p-3">
        {groups.map((group, index) => <div key={group.label} className={`pb-3 ${index ? "mt-3 border-t border-border pt-3" : ""}`}>
          <p className="px-2 pb-1 text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{group.label}</p>
          <ul className="grid gap-1">{group.sections.map(({ id, label }) => <li key={id}><button type="button" aria-current={activeSection === id ? "location" : undefined} onClick={() => navigateToSection(id)} className={`min-h-9 w-full rounded-md px-2 text-left text-sm font-medium ${activeSection === id ? "bg-sidebar-active text-white" : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"}`}>{label}</button></li>)}</ul>
        </div>)}
      </nav>
    </aside>
    <div className="min-w-0">{sections.map(({ id }, index) => <div key={id} hidden={activeSection !== id} aria-labelledby={`settings-label-${id}`} data-settings-section={id}>{children[index]}</div>)}</div>
  </>;
}
