"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SettingsContentPanel } from "./settings-content-panel";

type Preview = { id: string; label: string; subject: string; html: string };
export function EmailPreviews({ previews }: { previews: Preview[] }) {
  const [selected, setSelected] = useState(previews[0]?.id ?? "");
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const preview = previews.find(({ id }) => id === selected) ?? previews[0];
  return <SettingsContentPanel sectionId="settings-email-previews" eyebrow="Notifications" title="Email Previews" description="Read-only previews rendered with synthetic sample data.">
    <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <Select value={selected} onValueChange={setSelected}><SelectTrigger aria-label="Email template"><SelectValue /></SelectTrigger><SelectContent>{previews.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select>
      <div className="flex gap-2"><button type="button" aria-pressed={width === "desktop"} onClick={() => setWidth("desktop")} className="min-h-10 rounded-md border border-border px-3 text-sm aria-pressed:bg-sidebar-active aria-pressed:text-white">Desktop</button><button type="button" aria-pressed={width === "mobile"} onClick={() => setWidth("mobile")} className="min-h-10 rounded-md border border-border px-3 text-sm aria-pressed:bg-sidebar-active aria-pressed:text-white">Mobile</button></div>
    </div>
    {preview ? <><p className="mt-4 text-sm"><span className="font-semibold">Subject:</span> {preview.subject}</p><div className="mt-3 overflow-auto rounded-md border border-border bg-surface-muted p-3"><iframe title={`${preview.label} preview`} sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html} className="mx-auto block min-h-[640px] max-w-full border-0 bg-white" style={{ width: width === "desktop" ? 640 : 375 }} /></div></> : null}
  </SettingsContentPanel>;
}
