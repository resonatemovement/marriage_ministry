import type { ReactNode } from "react";

export function SettingsContentPanel({
  sectionId,
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  sectionId: string;
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return <section aria-labelledby={`${sectionId}-heading`} className="mt-7 rounded-lg border border-border bg-surface p-5 xl:mt-0">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{eyebrow}</p>
        <h2 id={`${sectionId}-heading`} className="font-heading mt-1 text-2xl font-bold text-text-primary">{title}</h2>
        <p className="mt-2 text-sm text-text-muted">{description}</p>
      </div>
      {actions}
    </header>
    {children}
  </section>;
}
