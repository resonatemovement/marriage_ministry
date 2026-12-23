import { GlobalActions } from "@/components/shared/global-actions";
import { APPLICATION_CONTENT_GUTTER_CLASS_NAME } from "@/components/layout/application-layout";

export function DashboardHeader({ scope }: { scope: "ministry" | "campus" }) {
  return (
    <header className="border-b border-border bg-surface">
      <div className={`flex min-h-18 items-center justify-between gap-4 py-3 lg:min-h-24 ${APPLICATION_CONTENT_GUTTER_CLASS_NAME}`}>
      <div className="min-w-0">
        <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{scope === "ministry" ? "Ministry-wide" : "Campus"} overview</p>
        <h1 className="font-heading mt-1 truncate text-xl font-bold text-text-primary">Dashboard</h1>
      </div>
      <GlobalActions className="hidden lg:flex" />
      </div>
    </header>
  );
}
