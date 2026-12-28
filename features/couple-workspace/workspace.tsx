import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

import { CounselingCaseOverview } from "@/components/shared/counseling-case-overview";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { counselingStatusLabel } from "@/lib/counseling/domain";
import type { PrepareEnrichDocument } from "@/features/prepare-enrich/model";
import { homeworkProgressLabel } from "@/features/homework/presentation";
import { homeworkProgressBadgeClass } from "@/features/homework/presentation";
import { MeetingRealtime } from "@/features/counseling-sessions/meeting-realtime";
import { CaseLifecycleRealtime } from "@/features/counseling-sessions/case-lifecycle-realtime";

import type { CoupleWorkspaceData } from "./queries";
import { CoupleBreadcrumb } from "./couple-breadcrumb";
import { HomeworkProgressRealtime } from "@/features/counseling-sessions/homework-progress-realtime";
import { AssessmentList } from "@/features/assessments/couple-experience";
import { WelcomeEmptyState } from "@/features/workspace/welcome-empty-state";

import { PageContainer } from "@/components/layout/page-container";
import { coupleWorkspaceIsReadyForNextSession } from "./readiness";

function dateTime(value: string) { return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }

function TeamCard({ team }: Pick<CoupleWorkspaceData, "team">) {
  return <Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Counseling Team</p><div className="mt-3">{team.counselor ? <Link href={`/workspace/contacts/${team.counselor.caseId}/${team.counselor.id}`} className="break-words text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent">{team.counselor.name}</Link> : <p className="text-sm text-text-muted">Not assigned</p>}</div></Card>;
}

function PrepareEnrichCard({ document, unavailable = false }: { document: PrepareEnrichDocument | null; unavailable?: boolean }) {
  return <Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Prepare &amp; Enrich</p><p className="font-heading mt-2 text-base font-bold text-text-primary">Couple Version</p>{document ? <><p className="mt-1 break-all text-sm text-text-muted">{document.fileName}</p><a href="/workspace/prepare-enrich" className="mt-4 inline-flex min-h-10 items-center rounded-md bg-brand-primary px-3 text-sm font-semibold text-white hover:bg-brand-primary/90">View / Download</a></> : <p className="mt-1 text-sm text-text-muted">{unavailable ? "Document details are temporarily unavailable." : "No document uploaded."}</p>}</Card>;
}

function CurrentSessionActionCard({ data }: { data: CoupleWorkspaceData }) {
  const session = data.currentSession;

  return <Card className="h-full p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Current Session</p>
      {session ? data.homeworkRequired ? data.homework ? <Badge className={homeworkProgressBadgeClass(data.homework.status)}>Homework: {homeworkProgressLabel(data.homework.status)}</Badge> : <p className="text-sm text-text-muted">Homework status unavailable</p> : <p className="text-sm text-text-muted">No Homework assigned for this Session</p> : null}
    </div>
    {session ? <div className="mt-3 flex flex-wrap items-center justify-start gap-3">
      <Link href={`/workspace/sessions/${session.caseSessionId}`} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primary/90 focus-visible:bg-brand-primary/90 focus-visible:outline-none">Open Session<ArrowRight className="size-4" aria-hidden="true" /></Link>
    </div> : <p className="mt-3 text-sm text-text-muted">Your counseling team will add Session access when your first Session is scheduled.</p>}
  </Card>;
}

function CompletedJourneyCard() {
  return <Card className="p-6 sm:p-8"><h2 className="font-heading text-2xl font-bold text-brand-secondary">Congratulations! You&apos;ve Completed the Program!</h2><p className="mt-4 max-w-2xl text-base leading-7 text-text-primary">You&apos;ve completed your counseling journey with Resonate. We hope the lessons, conversations, and time you&apos;ve invested together continue to strengthen your relationship.</p><p className="mt-3 max-w-2xl text-sm leading-6 text-text-muted">Your Session Material and completed Homework will remain available whenever you&apos;d like to revisit them.</p><Link href="/workspace/sessions" className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-md bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primary/90">Review Session Material<ArrowRight className="size-4" aria-hidden="true" /></Link></Card>;
}

function ReadinessBanner() {
  return <div role="status" className="flex items-center gap-2 rounded-md border border-success/25 bg-success-soft px-4 py-3 text-sm font-semibold text-success-strong"><CheckCircle2 className="size-5 shrink-0" aria-hidden="true" /><span>You&apos;re ready for your next Session!</span></div>;
}

export function CoupleWorkspace({ data, prepareEnrich, prepareEnrichUnavailable = false, readOnly = false, assessmentProfileId }: { data: CoupleWorkspaceData | null; prepareEnrich: PrepareEnrichDocument | null; prepareEnrichUnavailable?: boolean; readOnly?: boolean; assessmentProfileId?: string }) {
  if (!data) return <PageContainer width="wide"><CoupleBreadcrumb parent="Workspace" current="Couple Workspace" /><WelcomeEmptyState title="Your journey is getting ready" message="Your counseling workspace will fill in when a case is available. If you already have an assignment, your team can help you find it." /></PageContainer>;
  const status = counselingStatusLabel(data.status, Boolean(data.team.counselor), false) ?? data.status;
  const progress = data.currentSession ? `Session ${data.currentSession.actualSequence} of ${data.totalSessions}` : `Session 0 of ${data.totalSessions}`;
  const progressValue = data.totalSessions ? Math.min(100, ((data.currentSession?.actualSequence ?? 0) / data.totalSessions) * 100) : 0;
  const currentSession = data.completed ? "Counseling journey complete" : data.currentSession ? `Session ${data.currentSession.number}: ${data.currentSession.title}` : "Initial Meeting";
  return <PageContainer width="wide">
    {readOnly ? null : <><MeetingRealtime caseId={data.caseId} /><CaseLifecycleRealtime caseId={data.caseId} assessmentProfileId={assessmentProfileId} />{data.homeworkRevisionId ? <HomeworkProgressRealtime assignmentRevisionId={data.homeworkRevisionId} /> : null}</>}
    <CoupleBreadcrumb parent="Workspace" current="Couple Workspace" />
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]"><div className="min-w-0 space-y-4">
      <CounselingCaseOverview
        coupleName={data.coupleName}
        partners={data.partners}
        eyebrow="Couple Workspace"
        description="Follow your counseling journey, current Session, and next meeting."
        counselingStatus={status}
        currentSession={currentSession}
        currentSessionDetail={!data.completed && !data.currentSession ? "Your counseling team will share Session Materials and Homework after Session 1 is scheduled." : null}
        upcomingMeeting={data.nextMeeting ? `${dateTime(data.nextMeeting.startsAt)} · ${data.nextMeeting.location}` : "Not scheduled"}
      />
      {!readOnly && coupleWorkspaceIsReadyForNextSession(data) ? <ReadinessBanner /> : null}
      {data.completed ? <CompletedJourneyCard /> : <div className="grid items-stretch gap-4 sm:grid-cols-2"><CurrentSessionActionCard data={data} /><Card className="h-full p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Counseling Progress</p><p className="font-heading mt-2 text-lg font-bold text-text-primary">{progress}</p><div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-muted"><div className="h-full bg-brand-primary" style={{ width: `${progressValue}%` }} /></div></Card></div>}
      <AssessmentList assessments={data.assessments} returnContext="workspace" readOnly={readOnly} unavailable={data.assessmentsUnavailable} />
    </div><aside className="min-w-0 space-y-4"><TeamCard team={data.team} /><PrepareEnrichCard document={prepareEnrich} unavailable={prepareEnrichUnavailable} /></aside></section>
  </PageContainer>;
}
