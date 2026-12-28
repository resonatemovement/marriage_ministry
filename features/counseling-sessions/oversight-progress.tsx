"use client";

import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsListViewport, TabsTrigger } from "@/components/ui/tabs";
import { GroupedAvatars } from "@/components/shared/grouped-avatars";
import { CounselorAssessmentCards } from "@/features/assessments/counselor-assessment-management";
import type { CounselorAssessment } from "@/features/assessments/counselor-management-model";
import { formatCounselingMeetingDateTime } from "./meeting-date-time";
import { MeetingNotificationStatus, type MeetingNotificationDelivery } from "./meeting-notification-status";
import { couplePhotoSlots, counselingSessionPresentation } from "./presentation";
import type { CounselingSessionCard } from "./queries";
import type { CounselingOversightProgress } from "./oversight-queries";
import type { OversightTeamNode } from "./oversight-rail-queries";

function coupleCountLabel(count: number) {
  return `${count} ${count === 1 ? "Couple" : "Couples"}`;
}

function TeamNode({ team }: { team: OversightTeamNode }) {
  return <Collapsible className="min-w-0 rounded-md border border-border bg-white">
    <div className="flex min-w-0 items-center gap-2 px-2 py-2 sm:px-3">
      <CollapsibleTrigger className="group grid size-9 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none" aria-label={`Expand ${team.role} team ${team.name}`}>
        <ChevronRight className="size-4 group-data-[state=open]:hidden" aria-hidden="true" />
        <ChevronDown className="hidden size-4 group-data-[state=open]:block" aria-hidden="true" />
      </CollapsibleTrigger>
      <div className="min-w-0 flex-1">
        <Link href={team.href} className="block break-words text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent">{team.name}</Link>
        <p className="break-words text-xs text-text-muted">{team.role}{team.campus ? ` · ${team.campus}` : ""} · {coupleCountLabel(team.cases.length)}</p>
      </div>
    </div>
    <CollapsibleContent className="border-t border-border px-3 py-2">
      {team.cases.length ? <div className="space-y-2">{team.cases.map((item) => <CaseProgressRow key={item.caseId} item={item} href={`/workspace/oversight/teams/${team.id}/cases/${item.caseId}`} />)}</div> : <p className="py-1 text-xs text-text-muted">No active Couples assigned.</p>}
      {team.children.length ? <div className="mt-3 space-y-2 border-l-2 border-border pl-3">{team.children.map((child) => <TeamNode key={child.id} team={child} />)}</div> : null}
    </CollapsibleContent>
  </Collapsible>;
}

export function CaseProgressRow({ item, href }: { item: CounselingOversightProgress; href: string }) {
  return <Link href={href} className="block rounded-md bg-surface-muted/60 px-3 py-2 hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none">
    <span className="block break-words text-sm font-medium text-text-primary">{item.coupleName}</span>
    <span className="mt-0.5 block break-words text-xs text-text-muted">{item.caseStatus} · {item.sessionProgress}</span>
    <span className="block break-words text-xs text-text-muted">Next meeting: {item.nextMeetingAt ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(item.nextMeetingAt)) : "Not scheduled"}</span>
    <span className="block text-xs text-text-muted">Homework: {item.homeworkStatus}</span>
  </Link>;
}

export type CounselingProgressDetail = {
  progress: CounselingOversightProgress;
  session: CounselingSessionCard | null;
  assessments: CounselorAssessment[] | null;
  meetingNotifications: MeetingNotificationDelivery[];
};

function InlineSessionSummary({ card, progress }: { card: CounselingSessionCard | null; progress: string }) {
  if (!card) return <p className="text-sm text-text-muted">Session progress: {progress}</p>;
  const presentation = counselingSessionPresentation(card.state);
  const activeSession = card.state.caseSession?.title ?? card.state.session?.title;
  const materials = [...card.materialSessions].sort((left, right) => left.actualSequence - right.actualSequence);
  return <div className="grid gap-3 sm:grid-cols-2">
    <div className="rounded-md border border-border bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Current Session</p>
      <p className="font-heading mt-1 text-base font-bold text-text-primary">{presentation.statusLabel}{activeSession ? `: ${activeSession}` : ""}</p>
      <p className="mt-1 text-sm text-text-muted">{presentation.progress}</p>
    </div>
    <div className="rounded-md border border-border bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Session Materials</p>
      {materials.length ? <ul className="mt-2 divide-y divide-border">{materials.map((material) => <li key={material.id} className="py-2 text-sm first:pt-0 last:pb-0"><span className="font-medium text-text-primary">Session {material.templateSequence}: {material.title}</span>{material.id === card.state.caseSession?.id ? <Badge className="ml-2 bg-info-soft text-info-strong">Current</Badge> : null}</li>)}</ul> : <p className="mt-1 text-sm text-text-muted">No Session Materials are available.</p>}
    </div>
  </div>;
}

function InlineHomeworkSummary({ card, status }: { card: CounselingSessionCard | null; status: string }) {
  if (!card) return <p className="text-sm text-text-muted">Homework status: {status}</p>;
  if (!card.homeworkSessions.length) return <p className="text-sm text-text-muted">No counseling Sessions have been started yet.</p>;
  return <ol className="divide-y divide-border">{card.homeworkSessions.map((session) => <li key={session.caseSessionId} className="py-3 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h3 className="font-heading text-base font-bold text-text-primary">Session {session.templateSequence}: {session.title}</h3>{session.actualSequence !== session.templateSequence ? <p className="mt-1 text-xs text-text-muted">Counseling sequence: Session {session.actualSequence}</p> : null}</div><Badge className={session.status === "completed" ? "bg-success-soft text-success-strong" : "bg-info-soft text-info-strong"}>Counseling: {session.status === "completed" ? "Completed" : "Current"}</Badge></div>
    {!session.revisionAssigned ? <p className="mt-2 text-sm text-text-muted">No Homework was assigned for this Session.</p> : session.partners?.length ? <ul className="mt-2 grid gap-2 sm:grid-cols-2">{session.partners.map((partner) => <li key={partner.profileId} className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-surface-muted px-3 py-2"><span className="truncate text-sm font-medium text-text-primary">{partner.name}</span><span className="text-xs font-semibold capitalize text-text-secondary">{partner.status.replaceAll("_", " ")}</span></li>)}</ul> : <p className="mt-2 text-sm text-text-muted">Homework status is unavailable in this view.</p>}
  </li>)}</ol>;
}

function InlineMeetingsSummary({ detail }: { detail: CounselingProgressDetail }) {
  const card = detail.session;
  if (!card) {
    const nextMeetingAt = detail.progress.nextMeetingAt;
    return <p className="text-sm text-text-muted">Next meeting: {nextMeetingAt ? formatCounselingMeetingDateTime(nextMeetingAt) : "Not scheduled"}</p>;
  }
  const upcomingMeeting = card.state.meeting;
  return <div className="grid gap-3">
    <div className="rounded-md border border-border bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">Meetings</p>
      {upcomingMeeting ? <div className={`mt-2 rounded-md p-3 ${upcomingMeeting.cancelledAt ? "bg-danger-soft/70" : "bg-info-soft/70"}`}><p className={`text-xs font-semibold uppercase tracking-wide ${upcomingMeeting.cancelledAt ? "text-danger-strong" : "text-info-strong"}`}>{upcomingMeeting.cancelledAt ? "Cancelled Meeting" : "Upcoming Meeting"}</p><p className="mt-1 text-sm font-semibold text-text-primary">{formatCounselingMeetingDateTime(upcomingMeeting.startsAt)} · {upcomingMeeting.location}</p></div> : <p className="mt-2 text-sm text-text-muted">No upcoming meeting is scheduled.</p>}
      {card.state.pastMeetings.length ? <div className="mt-3 border-t border-border pt-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Meeting History</h3><ol className="mt-1 divide-y divide-border">{card.state.pastMeetings.map((meeting, index) => <li key={meeting.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-sm"><span className="font-medium text-text-primary">Meeting {index + 1} · {meeting.cancelledAt ? "Cancelled" : meeting.completedAt ? "Completed" : "Scheduled"}</span><span className="text-text-muted">{formatCounselingMeetingDateTime(meeting.startsAt)} · {meeting.location}</span></li>)}</ol></div> : <p className="mt-3 border-t border-border pt-3 text-sm text-text-muted">No previous meetings.</p>}
    </div>
    <div className="rounded-md border border-border bg-white p-3">
      {upcomingMeeting ? <MeetingNotificationStatus partners={card.partners.map(({ id, firstName, name }) => ({ id, firstName, name }))} deliveries={detail.meetingNotifications} compact /> : <><p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">Invitations &amp; Reminders</p><p className="mt-2 text-sm text-text-muted">Delivery history is available when a Meeting has been scheduled.</p></>}
    </div>
  </div>;
}

function InlineCaseProgress({ detail, teamId, defaultOpen }: { detail: CounselingProgressDetail; teamId: string; defaultOpen: boolean }) {
  const card = detail.session;
  const partners = card ? couplePhotoSlots(card.partners) : [];
  return <Collapsible defaultOpen={defaultOpen} className="rounded-lg border border-border bg-white">
    <div className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
      <CollapsibleTrigger className="group grid size-9 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none" aria-label={`Toggle counseling progress for ${detail.progress.coupleName}`}>
        <ChevronRight className="size-4 group-data-[state=open]:hidden" aria-hidden="true" />
        <ChevronDown className="hidden size-4 group-data-[state=open]:block" aria-hidden="true" />
      </CollapsibleTrigger>
      {card ? <GroupedAvatars people={partners} label={`${detail.progress.coupleName} partner photos`} /> : null}
      <div className="min-w-0 flex-1">
        <Link href={`/workspace/oversight/teams/${teamId}/cases/${detail.progress.caseId}`} className="block break-words text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent">{detail.progress.coupleName}</Link>
        <p className="mt-0.5 break-words text-xs text-text-muted">{detail.progress.caseStatus} · {detail.progress.sessionProgress} · Homework: {detail.progress.homeworkStatus}</p>
      </div>
    </div>
    <CollapsibleContent className="border-t border-border px-3 py-3 sm:px-4 sm:py-4">
      <Tabs defaultValue="session" className="min-w-0">
        <TabsListViewport><TabsList aria-label={`${detail.progress.coupleName} counseling sections`} className="min-w-max justify-start"><TabsTrigger value="session">Session</TabsTrigger><TabsTrigger value="homework">Homework</TabsTrigger><TabsTrigger value="meetings">Meetings &amp; Reminders</TabsTrigger><TabsTrigger value="assessments">Assessments</TabsTrigger></TabsList></TabsListViewport>
        <TabsContent value="session"><InlineSessionSummary card={card} progress={detail.progress.sessionProgress} /></TabsContent>
        <TabsContent value="homework"><InlineHomeworkSummary card={card} status={detail.progress.homeworkStatus} /></TabsContent>
        <TabsContent value="meetings"><InlineMeetingsSummary detail={detail} /></TabsContent>
        <TabsContent value="assessments">{card && detail.assessments
          ? <CounselorAssessmentCards assessments={detail.assessments} canReadResults activeCaseSessionId={card.state.caseSession?.id ?? null} partnerOrder={card.partners.map(({ id, name, gender }) => ({ id, name, gender: gender ?? null }))} showHeading={false} compactSummary />
          : <p className="text-sm text-text-muted">Assessment summaries are unavailable in this view.</p>}</TabsContent>
      </Tabs>
    </CollapsibleContent>
  </Collapsible>;
}

export function OversightTeamList({ title, teams, empty }: { title: string; teams: readonly OversightTeamNode[]; empty: string }) {
  return <Card className="min-w-0 p-4">
    <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-base font-semibold text-text-primary">{title}</h2><span className="text-sm font-medium text-text-muted">{teams.length}</span></div>
    {teams.length ? <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto">{teams.map((team) => <TeamNode key={team.id} team={team} />)}</div> : <p className="mt-3 text-sm text-text-muted">{empty}</p>}
  </Card>;
}

export function TeamCounselingProgress({ teamId, progress, childTeams = [], inline = false, details = [], description = "Cases directly assigned to this team." }: { teamId: string; progress: readonly CounselingOversightProgress[]; childTeams?: readonly OversightTeamNode[]; inline?: boolean; details?: readonly CounselingProgressDetail[]; description?: string }) {
  if (inline) {
    const detailsByCase = new Map(details.filter(({ progress }) => progress.teamId === teamId).map((detail) => [detail.progress.caseId, detail]));
    const progressDetails = progress.filter((item) => item.teamId === teamId).map((item) => ({
      session: null,
      assessments: null,
      meetingNotifications: [],
      ...detailsByCase.get(item.caseId),
      progress: item,
    }));
    return <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-heading text-lg font-bold text-text-primary">Counseling Progress</h2><p className="mt-1 text-sm text-text-muted">{description}</p></div><span className="text-sm font-medium text-text-muted">{progressDetails.length}</span></div>
      {progressDetails.length ? <div className="mt-4 space-y-3">{progressDetails.map((detail, index) => <InlineCaseProgress key={detail.progress.caseId} detail={detail} teamId={teamId} defaultOpen={index === 0} />)}</div> : <p className="mt-3 text-sm text-text-muted">No active Couples assigned to this team.</p>}
    </Card>;
  }
  return <>
    <Card className="min-w-0 p-4 sm:p-5">
      <h2 className="font-heading text-lg font-bold text-text-primary">Counseling Progress</h2>
      {progress.length ? <div className="mt-3 space-y-2">{progress.map((item) => <CaseProgressRow key={item.caseId} item={item} href={`/workspace/oversight/teams/${teamId}/cases/${item.caseId}`} />)}</div> : <p className="mt-2 text-sm text-text-muted">No active Couples assigned to this team.</p>}
    </Card>
    {childTeams.length ? <Card className="min-w-0 p-3 sm:p-4">
      <h2 className="font-heading text-base font-semibold text-text-primary">Supervised Counselor Teams</h2>
      <div className="mt-3 space-y-2">{childTeams.map((team) => <TeamNode key={team.id} team={team} />)}</div>
    </Card> : null}
  </>;
}
