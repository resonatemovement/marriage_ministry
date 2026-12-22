import Link from "next/link";
import { Plus } from "lucide-react";

import { Card } from "@/components/ui/card";
import { SegmentedNavigation, segmentedNavigationItemClassName } from "@/components/ui/segmented-navigation";

import { SESSION_STATUSES, sessionStatusLabel, type SessionStatus } from "./model";
import type { SessionSummary } from "./types";

import { PageContainer } from "@/components/layout/page-container";

function updatedLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(value));
}

function statusClass(status: SessionStatus) {
  return status === "published" ? "bg-success-soft text-success-strong" : status === "archived" ? "bg-surface-muted text-text-muted" : "bg-sidebar-accent text-brand-primary";
}

export function SessionList({ sessions, status }: { sessions: SessionSummary[]; status?: SessionStatus }) {
  return <PageContainer width="wide">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">Marriage Ministry</p><h1 className="font-heading mt-1 text-3xl font-bold text-text-primary">Session Builder</h1><p className="mt-2 text-sm text-text-muted">Create and manage counseling sessions.</p></div><Link href="/session-builder/new" className="inline-flex min-h-10 items-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-primary/90"><Plus className="size-4" aria-hidden="true" />Create a Session</Link></div>
    <SegmentedNavigation label="Session filters" className="mt-6">
      <Link href="/session-builder" aria-current={!status ? "page" : undefined} className={segmentedNavigationItemClassName(!status)}>All</Link>
      {SESSION_STATUSES.filter((item) => item !== "archived").map((item) => <Link key={item} href={`/session-builder?status=${item}`} aria-current={status === item ? "page" : undefined} className={segmentedNavigationItemClassName(status === item)}>{sessionStatusLabel(item)}</Link>)}
    </SegmentedNavigation>
    {sessions.length ? <><div className="mt-6 grid gap-3 md:hidden">{sessions.map((session) => <Link key={session.id} href={`/session-builder/${session.id}`} className="rounded-lg border border-border bg-surface p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">Session {session.curriculumNumber}</p><h2 className="mt-1 font-heading font-bold text-text-primary">{session.title}</h2></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(session.status)}`}>{sessionStatusLabel(session.status)}</span></div><p className="mt-3 text-sm text-text-muted">Updated {updatedLabel(session.updatedAt)}</p></Link>)}</div><Card className="mt-6 hidden overflow-x-auto md:block"><table className="w-full text-left text-sm"><thead className="bg-surface-muted text-xs text-text-muted"><tr>{["Session number", "Title", "Status", "Updated", ""].map((heading) => <th key={heading} className="px-5 py-3 font-medium">{heading}</th>)}</tr></thead><tbody className="divide-y divide-border">{sessions.map((session) => <tr key={session.id}><td className="px-5 py-4 font-semibold text-text-primary">{session.curriculumNumber}</td><td className="px-5 py-4 font-heading font-bold text-text-primary">{session.title}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(session.status)}`}>{sessionStatusLabel(session.status)}</span></td><td className="px-5 py-4 text-text-muted">{updatedLabel(session.updatedAt)}</td><td className="px-5 py-4 text-right"><Link href={`/session-builder/${session.id}`} className="font-semibold text-brand-primary hover:underline">Edit</Link></td></tr>)}</tbody></table></Card></> : <Card className="mt-6 p-10 text-center"><h2 className="font-heading text-lg font-bold text-text-primary">No sessions yet</h2><p className="mt-2 text-sm text-text-muted">Create your first session to begin building counseling content.</p></Card>}
  </PageContainer>;
}
