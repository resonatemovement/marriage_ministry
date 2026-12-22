import { CounselingCaseOverview } from "@/components/shared/counseling-case-overview";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Card } from "@/components/ui/card";
import { counselingStatusLabel } from "@/lib/counseling/domain";
import { counselingProgressPercent } from "./presentation";
import type { CounselingOversightProgress } from "./oversight-queries";
import type { CounselingOversightIdentity } from "./oversight-queries";

import { PageContainer } from "@/components/layout/page-container";

export function OversightCaseDetail({ item, identity }: { item: CounselingOversightProgress; identity: CounselingOversightIdentity | null }) {
  const nextMeeting = item.nextMeetingAt
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(item.nextMeetingAt))
    : "Not scheduled";
  const progress = counselingProgressPercent(item.sessionProgress, item.caseStatus === "finished");
  const status = counselingStatusLabel(item.caseStatus, true, false) ?? item.caseStatus;
  const coupleName = identity?.coupleName ?? item.coupleName;
  return <PageContainer width="standard">
    <Breadcrumb className="mb-5"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink href="/workspace">Workspace</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{coupleName}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>
    <CounselingCaseOverview
      coupleName={coupleName}
      partners={identity?.partners ?? []}
      partnerNames={identity?.partners.map((partner) => partner.name).join(" & ")}
      eyebrow="Read-only counseling progress"
      description="Authorized, read-only overview of this counseling case."
      counselingStatus={status}
      currentSession={item.sessionProgress}
      upcomingMeeting={nextMeeting}
    />
    <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <Card className="p-5"><h2 className="font-heading text-lg font-bold text-text-primary">Counseling Progress</h2><p className="mt-1 text-sm text-text-muted">Program progress</p>
        <p className="mt-5 text-sm text-text-muted">{progress === null ? "Session progress is not available." : `${Math.round(progress)}% of published Sessions completed.`}</p>
        {progress !== null ? <div role="progressbar" aria-label="Counseling program progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} className="mt-3 h-2 overflow-hidden rounded-full bg-surface-muted"><div className="h-full bg-brand-primary" style={{ width: `${progress}%` }} /></div> : null}
      </Card>
      <aside className="space-y-4"><Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Homework completion</p><p className="font-heading mt-2 text-base font-bold text-text-primary">{item.homeworkStatus}</p></Card><Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Counselor of record</p><p className="font-heading mt-2 text-base font-bold text-text-primary">{item.teamName}</p></Card></aside>
    </section>
    <p className="mt-4 text-xs text-text-muted">This oversight view contains progress summaries only. Counseling notes, Homework answers, and participant responses are not available here.</p>
  </PageContainer>;
}
