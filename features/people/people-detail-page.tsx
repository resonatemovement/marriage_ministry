import { Check, Clock3, Mail, Phone, UserRound, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsListViewport, TabsTrigger } from "@/components/ui/tabs";

import { PeopleDetailActions } from "./people-detail-actions";
import type { PeopleDetailActionContext } from "./detail-actions-model";
import { type OperationalStatus, type PeopleDetail, type PeopleDetailMember } from "./detail-model";
import { counselingStatusLabel } from "@/lib/counseling/domain";
import { assessmentCompletionLabel, campusSessionSummary, homeworkCompletionLabel, type CoupleOversightProgress } from "./oversight-summary";
import { ResendInvitationButton } from "./resend-invitation-button";
import { EditPendingInvitationButton } from "./edit-pending-invitation-button";
import { ResendSetupButton } from "./resend-setup-button";
import { formatPhoneInput } from "@/features/onboarding/phone";
import { AssignedCouples } from "./assigned-couples";
import { RelationshipCard } from "./relationship-card";
import { UnassignOperationalRelationship } from "./unassign-operational-relationship";
import { UnassignCounselorOfRecord } from "./unassign-counselor-of-record";
import { PeopleBreadcrumbs, peopleDetailHref, type PeopleBreadcrumb } from "./breadcrumbs";
import { AdminOnboardingRecovery } from "@/features/onboarding/admin-recovery";
import { PersonLifecycle } from "./person-lifecycle";
import { TeamLifecycle } from "./team-lifecycle";
import { OperationalHierarchyDialog } from "./operational-hierarchy";
import { TeamCounselingProgress, type CounselingProgressDetail } from "@/features/counseling-sessions/oversight-progress";
import type { CounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";
import type { OversightTeamNode } from "@/features/counseling-sessions/oversight-rail-queries";
import type { OperationalHierarchy } from "./operational-hierarchy-model";
import { PrepareEnrichAdminManager } from "@/features/prepare-enrich/admin-manager";
import type { PrepareEnrichDocument } from "@/features/prepare-enrich/model";
import { PartnerDetailsEditor } from "./partner-details-editor";
import { ReorderMembersButton } from "./reorder-members-button";
import { CounselorAssessmentCards } from "@/features/assessments/counselor-assessment-management";
import type { CounselorAssessment } from "@/features/assessments/counselor-management-model";
import type { CounselingSessionCard } from "@/features/counseling-sessions/queries";
import { homeworkProgressBadgeClass, homeworkProgressLabel } from "@/features/homework/presentation";
import { ReopenHomeworkButton } from "@/features/counseling-sessions/homework-reopen-button";
import { StatusBadge } from "@/features/intake-requests/intake-pages";
import { intakeDetailHref } from "@/features/intake-requests/breadcrumbs";
import { isIntakeRequestStatus } from "@/features/intake-requests/model";

import { PageContainer } from "@/components/layout/page-container";

const typeLabels = {
  couples: "Couple",
  coaches: "Coach Team",
  counselors: "Counselor Team",
  admins: "Admin Profile",
  campus_leads: "Campus Lead Team",
  authors: "Author Profile",
};
const peopleDetailMemberAvatarClass = "size-40 rounded-full border-4 border-surface-muted object-cover sm:size-[200px]";
const peopleDetailMemberAvatarSize = 200;
const campusLeadActionRoles = new Set(["couple", "coach", "counselor"]);

function canCampusLeadManageMember(context: PeopleDetailActionContext | null, member: PeopleDetailMember, groupType: Extract<PeopleDetail, { kind: "group" }> ["type"]) {
  if (context?.mode !== "campus_lead") return false;
  return member.pending
    ? groupType === "couples" || groupType === "coaches" || groupType === "counselors"
    : member.roles.some((role) => campusLeadActionRoles.has(role));
}

function managedMemberEditor(detail: Extract<PeopleDetail, { kind: "group" }>, member: PeopleDetailMember, context: PeopleDetailActionContext | null) {
  if (member.pending || !(context?.mode === "admin" || canCampusLeadManageMember(context, member, detail.type))) return undefined;
  return <PartnerDetailsEditor coupleGroupId={detail.id} profileId={member.id} firstName={member.firstName} lastName={member.lastName} phone={member.phone} email={member.email} gender={member.gender} managed showGender={detail.type === "couples"} />;
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function statusTone(status: OperationalStatus) {
  return status.tone === "attention" ? "bg-warning-soft text-warning-strong" : status.tone === "positive" ? "bg-success-soft text-success-strong" : "bg-surface-muted text-text-muted";
}

function ChecklistItem({ label, complete }: { label: string; complete: boolean }) {
  const Icon = complete ? Check : Clock3;
  return <li className="flex items-center gap-2 text-sm text-text-muted"><span className={complete ? "grid size-5 place-items-center rounded-full bg-success-soft text-success-strong" : "grid size-5 place-items-center rounded-full bg-warning-soft text-warning-strong"}><Icon className="size-3.5" aria-hidden="true" /></span>{label}</li>;
}

export function PeopleDetailMemberCard({ member, recoveryCampuses = [], canRecover = false, canResendInvitation = false, canRecoverOnboarding = false, detailsEditor, showGender = false, compact = false, horizontal = false }: {
  member: PeopleDetailMember;
  recoveryCampuses?: { id: string; name: string; active: boolean }[];
  canRecover?: boolean;
  canResendInvitation?: boolean;
  canRecoverOnboarding?: boolean;
  detailsEditor?: ReactNode;
  showGender?: boolean;
  compact?: boolean;
  horizontal?: boolean;
}) {
  const smallAvatar = compact || horizontal;
  const avatarClass = smallAvatar ? "size-20 rounded-full border-4 border-surface-muted object-cover" : peopleDetailMemberAvatarClass;
  const placeholderClass = smallAvatar ? "size-20" : "size-40 sm:size-[200px]";
  const avatarSize = horizontal ? 80 : peopleDetailMemberAvatarSize;
  const accountReady = member.accountAccessState === "active_account";
  const nameAndContact = <>
    <h3 className={`font-heading break-words text-lg font-bold text-text-primary ${horizontal ? "" : "mt-4"}`}>{member.name}</h3>
    {member.email ? <p className="mt-1 flex max-w-full items-center gap-1.5 break-all text-sm text-text-muted"><Mail className="size-3.5 shrink-0" aria-hidden="true" />{member.email}</p> : null}
    {!member.pending ? <p className="mt-1 flex items-center gap-1.5 text-sm text-text-muted"><Phone className="size-3.5 shrink-0" aria-hidden="true" />{member.phone ? formatPhoneInput(member.phone) : "Phone not provided"}</p> : null}
  </>;
  const status = member.pending
    ? <div className={horizontal ? "mt-2" : "mt-6 border-t border-border/70 pt-5"}>
      <p className="text-sm font-semibold text-text-muted">Account: Invitation pending</p>
      <p className="mt-1 text-xs leading-5 text-text-muted">{member.deliveryStatus === "Delivery Failed" ? "The invitation is still pending. Email delivery could not be completed." : member.deliveryStatus === "Sent" ? "The invitation is still pending." : member.deliveryStatus === "Not sent" ? "No delivery attempt has completed yet." : "Delivery history is unavailable."}</p>
    </div>
    : <ul className={horizontal ? "mt-2 space-y-1" : "mt-6 space-y-3 border-t border-border/70 pt-5"}>
      <ChecklistItem label={`Account: ${accountReady ? "Active" : member.accountStatus}`} complete={accountReady} />
      <ChecklistItem label={member.onboardingComplete ? "Onboarding: Complete" : `Onboarding: ${member.onboardingStatus.replace("Onboarding ", "")}`} complete={member.onboardingComplete} />
    </ul>;

  return <Card className="min-w-0 p-5">
    <div className={horizontal ? "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3" : "flex flex-col items-center text-center"}>
      {!member.pending && member.photoUrl
        ? <Image src={member.photoUrl} alt={`${member.name} profile`} width={avatarSize} height={avatarSize} unoptimized className={avatarClass} />
        : <div className={`grid ${placeholderClass} place-items-center rounded-full border-4 border-surface-muted bg-sidebar-accent text-sidebar-active`} aria-label={member.pending ? undefined : `${member.name} profile placeholder`}><UserRound className={horizontal ? "size-8" : "size-11"} aria-hidden="true" /></div>}
      {horizontal ? <div className="min-w-0">{nameAndContact}{status}</div> : nameAndContact}
    </div>
    {!horizontal ? status : null}
    {member.pending
      ? (canRecover || canResendInvitation) && member.invitationId ? <div className="mt-3 flex flex-wrap items-center justify-center gap-3">{(canRecover || member.resendEligible !== false) ? <ResendInvitationButton invitationId={member.invitationId} className="" /> : null}<EditPendingInvitationButton invitationId={member.invitationId} firstName={member.firstName ?? ""} lastName={member.lastName ?? ""} email={member.email ?? ""} phone={member.phone} gender={member.gender} showGender={showGender} /></div> : null
      : <>
        {detailsEditor}
        {canRecover && member.accountAccessState === "setup_incomplete" && member.invitationId ? <ResendSetupButton invitationId={member.invitationId} /> : null}
        {(canRecover || canRecoverOnboarding) && accountReady && !member.onboardingComplete ? <AdminOnboardingRecovery profileId={member.id} firstName={member.firstName} lastName={member.lastName} phone={member.phone} campusId={member.campusId ?? null} email={member.email} missing={member.onboardingMissing ?? []} readinessVerified={member.onboardingReadinessVerified ?? false} stateEligible={member.onboardingStateEligible ?? false} completionEligible={member.onboardingCompletionEligible ?? false} campuses={canRecoverOnboarding ? recoveryCampuses.filter((campus) => campus.id === member.campusId) : recoveryCampuses} /> : null}
      </>}
  </Card>;
}

function SummaryPanel({ label, value }: { label: string; value: string }) {
  return <Card className="min-w-0 p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</p><p className="font-heading mt-2 break-words text-base font-bold text-text-primary">{value}</p></Card>;
}

export function CoupleIntakeOriginCard({ origin, returnTo }: { returnTo?: string; origin: NonNullable<Extract<PeopleDetail, { kind: "group" }> ["intakeOrigin"]> }) {
  return <Card className="min-w-0 p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Created from Intake Request</p><p className="font-heading mt-2 break-words text-base font-bold text-text-primary">{origin.name ?? "Submitted Couple"}</p><div className="mt-2 flex flex-wrap items-center gap-2">{isIntakeRequestStatus(origin.status) ? <StatusBadge status={origin.status} /> : <span className="text-sm text-text-muted">{origin.status}</span>}<span className="text-sm text-text-muted">Submitted {origin.submittedAt ? dateLabel(origin.submittedAt) : "—"}</span></div></div><Link href={intakeDetailHref(origin.id, returnTo)} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-primary hover:underline">View Intake Request <span aria-hidden="true">›</span></Link></div></Card>;
}

function coupleCountLabel(count: number) {
  return `${count} ${count === 1 ? "Couple" : "Couples"}`;
}


function DetailHeader({ detail, context, hierarchy = null, coupleCounselingStatus, compact = false }: { detail: PeopleDetail; context: PeopleDetailActionContext | null; hierarchy?: OperationalHierarchy | null; coupleCounselingStatus?: string | null; compact?: boolean }) {
  const primaryStatus = detail.kind === "group" ? detail.operationalStatuses[0] : null;
  const identity = <div className="flex items-start gap-4"><div className="grid size-12 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-sidebar-active"><UsersRound className="size-6" aria-hidden="true" /></div><div className="min-w-0"><p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{typeLabels[detail.type]}</p><h1 className="font-heading mt-1 break-words text-2xl font-bold text-text-primary sm:text-3xl">{detail.name}</h1><p className="mt-2 text-sm text-text-muted">{detail.campus ?? "Campus not assigned"}{coupleCounselingStatus ? ` · Counseling: ${coupleCounselingStatus}` : ""} · Updated {dateLabel(detail.updatedAt)}</p></div></div>;
  const controls = <>{context ? <PeopleDetailActions detail={detail} context={context} onlyEdit /> : null}{hierarchy && detail.kind === "group" ? <OperationalHierarchyDialog hierarchy={hierarchy} currentId={detail.id} /> : null}</>;
  const status = primaryStatus ? <Badge className={`w-fit shrink-0 px-3 py-1.5 text-sm ${statusTone(primaryStatus)}`}>{primaryStatus.label}</Badge> : null;
  if (compact) return <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
    {identity}
    {status || context ? <div className="flex flex-wrap items-center gap-2">{status}{controls}</div> : null}
  </div>;
  return <div className="flex flex-col gap-4 border-b border-border/70 p-5">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">{identity}{status}</div>
    <div className="flex flex-wrap gap-2">{controls}</div>
  </div>;
}

function ReadinessStrip({ detail }: { detail: Extract<PeopleDetail, { kind: "group" }> }) {
  const ready = detail.members.length === 2 && detail.members.every((member) => member.accountStatus === "Active" && (detail.type !== "couples" || member.onboardingComplete));
  const label = ready ? detail.type === "couples" ? "Both partners are ready" : "Team members are ready" : detail.type === "couples" ? "Partner setup incomplete" : "Team member setup incomplete";
  return <div className={ready ? "flex items-start gap-3 border-t border-success-strong/15 bg-success-soft px-5 py-4 text-success-strong sm:px-6" : "flex items-start gap-3 border-t border-warning-strong/15 bg-warning-soft px-5 py-4 text-warning-strong sm:px-6"}><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/70"><Check className="size-3.5" aria-hidden="true" /></span><div><p className="text-sm font-bold">{label}</p><p className="mt-0.5 text-xs opacity-80">Account readiness is tracked separately from operational assignment.</p></div></div>;
}

export function CoupleSessionsTab({ sessionSummary, canReopenHomework = false }: { sessionSummary: CounselingSessionCard | null; canReopenHomework?: boolean }) {
  if (!sessionSummary?.homeworkSessions.length) return <Card className="p-5"><p className="text-sm text-text-muted">No counseling Sessions are available for this Couple.</p></Card>;
  const activeCaseSessionId = sessionSummary.state?.caseSession?.id;
  const canReopenCurrentSession = canReopenHomework && Boolean(activeCaseSessionId);
  return <Card className="p-5"><ol className="divide-y divide-border">{sessionSummary.homeworkSessions.map((session) => <li key={session.caseSessionId} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h3 className="font-heading text-base font-bold text-text-primary">Session {session.templateSequence}: {session.title}</h3>{session.actualSequence !== session.templateSequence ? <p className="mt-1 text-xs text-text-muted">Counseling sequence: Session {session.actualSequence}</p> : null}</div><Badge className={session.status === "completed" ? "bg-success-soft text-success-strong" : "bg-info-soft text-info-strong"}>Counseling: {session.status === "completed" ? "Completed" : "Current"}</Badge></div><div className="mt-3 border-t border-border/70 pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Partner Homework status</p>{!session.revisionAssigned ? <p className="mt-2 text-sm text-text-muted">No Homework assignment for this Session.</p> : session.partners?.length ? <ul className="mt-2 grid gap-2 sm:grid-cols-2">{session.partners.map((partner) => {
    const submitted = partner.status === "submitted" || partner.status === "reviewed";
    const canReopenPartner = canReopenCurrentSession && session.caseSessionId === activeCaseSessionId && session.status === "active" && submitted;
    return <li key={partner.profileId} className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-surface-muted px-3 py-2"><span className="truncate text-sm font-medium text-text-primary">{partner.name}</span><div className="flex shrink-0 items-center gap-2"><Badge className={homeworkProgressBadgeClass(partner.status)}>{homeworkProgressLabel(partner.status)}</Badge>{submitted || canReopenPartner ? <ReopenHomeworkButton caseId={sessionSummary.caseId} progressId={partner.progressId} partnerName={partner.name} viewAnswersHref={submitted ? `/workspace/cases/${sessionSummary.caseId}/homework/${partner.progressId}` : undefined} canReopen={canReopenPartner} /> : null}</div></li>;
  })}</ul> : <p className="mt-2 text-sm text-text-muted">Homework status is unavailable in this view.</p>}</div></li>)}</ol></Card>;
}

function CoupleAssessmentProgress({ assessments }: { assessments: CounselorAssessment[] | null }) {
  if (!assessments?.length) return <SummaryPanel label="Assessment Progress" value="No Assessments configured" />;
  const required = assessments.filter(({ schedule }) => schedule?.requiredForProgression);
  const complete = required.filter(({ partners }) => partners.length === 2 && partners.every(({ status }) => status === "completed")).length;
  return <Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assessment Progress</p><p className="font-heading mt-2 text-base font-bold text-text-primary">{required.length ? `${complete} of ${required.length} required complete` : "No required Assessments"}</p><p className="mt-1 text-sm text-text-muted">{assessments.length} Assessment{assessments.length === 1 ? "" : "s"} assigned</p></Card>;
}

function CurrentSessionSummary({ sessionSummary }: { sessionSummary: CounselingSessionCard | null }) {
  const session = sessionSummary?.state;
  const title = session?.caseSession?.title ?? session?.session?.title ?? null;
  return <Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Current Session</p>{session ? <><p className="font-heading mt-2 text-base font-bold text-text-primary">{session.label}{title ? `: ${title}` : ""}</p>{session.detail !== title ? <p className="mt-1 text-sm text-text-muted">{session.detail}</p> : null}</> : <p className="mt-2 text-sm text-text-muted">No active counseling Session.</p>}</Card>;
}

function CoupleOverviewTab({ detail, context }: { detail: Extract<PeopleDetail, { kind: "group" }>; context: PeopleDetailActionContext | null }) {
  return <><div className="grid gap-4 sm:grid-cols-2">{detail.members.map((member) => <PeopleDetailMemberCard key={member.id} member={member} compact showGender canRecover={context?.mode === "admin"} canResendInvitation={context?.mode === "admin" || canCampusLeadManageMember(context, member, detail.type)} canRecoverOnboarding={canCampusLeadManageMember(context, member, detail.type)} recoveryCampuses={context?.campuses ?? []} detailsEditor={managedMemberEditor(detail, member, context)} />)}</div><div className="-mx-5 mt-5"><ReadinessStrip detail={detail} /></div></>;
}

function GroupDetail({ detail, context, trail, isSuperAdmin, prepareEnrich, assessmentManagement, sessionSummary, canReopenHomework, campusProgress, intakeReturnTo, readOnlySupervisoryView, oversightProgress, oversightChildren, oversightProgressDetails }: { detail: Extract<PeopleDetail, { kind: "group" }>; context: PeopleDetailActionContext | null; trail: string[]; isSuperAdmin: boolean; prepareEnrich: { counselingCaseId: string | null; documents: PrepareEnrichDocument[] } | null; assessmentManagement: { assessments: CounselorAssessment[] } | null; sessionSummary: CounselingSessionCard | null; canReopenHomework: boolean; campusProgress: CoupleOversightProgress | null; intakeReturnTo: string; readOnlySupervisoryView: boolean; oversightProgress: CounselingOversightProgress[] | null; oversightChildren: OversightTeamNode[]; oversightProgressDetails: CounselingProgressDetail[] | null }) {
  const memberTitle = detail.type === "couples" ? "Partners" : detail.type === "coaches" ? "Coach Members" : detail.type === "counselors" ? "Counselor Members" : "Campus Lead Members";
  const counselorRows = oversightChildren.length
    ? oversightChildren.map((team) => ({ id: team.id, name: team.name, metadata: `Counselor · ${team.campus ?? "Campus not assigned"} · ${coupleCountLabel(team.cases.length)}`, href: peopleDetailHref(team.id, trail), action: context?.mode === "admin" ? <UnassignOperationalRelationship key={`coach-counselor-${team.id}`} sourceId={detail.id} sourceName={detail.name} targetId={team.id} targetName={team.name} /> : undefined }))
    : context?.currentCounselorTeams.map((team) => ({ id: team.id, name: team.name, metadata: `Counselor · ${team.campus ?? "Campus not assigned"}${typeof team.caseCount === "number" ? ` · ${coupleCountLabel(team.caseCount)}` : ""}`, href: peopleDetailHref(team.id, trail), action: context.mode === "admin" ? <UnassignOperationalRelationship key={`coach-counselor-${team.id}`} sourceId={detail.id} sourceName={detail.name} targetId={team.id} targetName={team.name} /> : undefined })) ?? [];
  const counselorPanel = detail.type === "coaches" && context ? <RelationshipCard title="Counselors" rows={counselorRows} empty="No counselors assigned." footer={<PeopleDetailActions detail={detail} context={context} hideEdit compact />} /> : null;
  const assignedCouplesPanel = detail.type === "coaches" && context ? <AssignedCouples detailId={detail.id} teamName={detail.name} assignedCouples={detail.assignedCouples} eligibleCouples={context.eligibleCouples} canManage={context.mode === "admin" || context.mode === "campus_lead"} canUnassign={context.mode === "admin"} teamType="coach" trail={trail} /> : null;
  const directCouplesPanel = detail.type === "campus_leads" && context ? <AssignedCouples detailId={detail.id} teamName={detail.name} assignedCouples={detail.assignedCouples} eligibleCouples={context.eligibleCouples} canManage={context.mode === "admin" || context.mode === "campus_lead"} canUnassign={context.mode === "admin"} teamType="campus_lead" trail={trail} /> : null;
  const counselorCouplesPanel = detail.type === "counselors" && context ? <AssignedCouples detailId={detail.id} teamName={detail.name} assignedCouples={detail.assignedCouples} eligibleCouples={context.eligibleCouples} canManage={context.mode === "admin" || context.mode === "campus_lead"} canUnassign={context.mode === "admin"} teamType="counselor" trail={trail} /> : null;
  const coupleCounselorPanel = detail.type === "couples" && context ? <RelationshipCard title="Counselor" rows={context.currentCounselorTeam ? [{ id: context.currentCounselorTeam.id, name: context.currentCounselorTeam.name, metadata: `${context.currentCounselorTeam.type === "campus_lead" ? "Campus Lead" : context.currentCounselorTeam.type === "coach" ? "Coach" : "Counselor"}${context.currentCounselorTeam.campus ? ` · ${context.currentCounselorTeam.campus}` : ""}`, href: peopleDetailHref(context.currentCounselorTeam.id, trail), action: context.mode === "admin" ? <UnassignCounselorOfRecord coupleId={detail.id} coupleName={detail.name} teamName={context.currentCounselorTeam.name} /> : undefined }] : []} empty="Not assigned" footer={<PeopleDetailActions detail={detail} context={context} hideEdit compact />} /> : null;
  const intakeOrigin = detail.type === "couples" && detail.intakeOrigin ? <CoupleIntakeOriginCard origin={detail.intakeOrigin} returnTo={intakeReturnTo} /> : null;
  const inlineProgressPanel = detail.type !== "couples" && oversightProgress
    ? <TeamCounselingProgress
      teamId={detail.id}
      progress={oversightProgress}
      inline
      details={oversightProgressDetails ?? []}
      description={detail.type === "coaches" && !readOnlySupervisoryView
        ? "Direct Coach cases only. Supervised Counselor cases remain in the Counselors card."
        : "Cases directly assigned to this team."}
    />
    : null;
  if (detail.type === "couples" && (context?.mode === "admin" || campusProgress)) {
    const counselingStatus = counselingStatusLabel(detail.counselingStatus, Boolean(detail.counselorAssignment), detail.operationalStatuses[0]?.label === "Awaiting Counselor Assignment") ?? "—";
    return <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-5"><Card className="min-w-0 overflow-hidden"><DetailHeader detail={detail} context={context} coupleCounselingStatus={counselingStatus} /><div className="min-w-0 p-5"><Tabs defaultValue="overview" className="min-w-0"><TabsListViewport><TabsList aria-label="Couple details sections" className="min-w-max justify-start"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="sessions-homework">Sessions &amp; Homework</TabsTrigger><TabsTrigger value="assessments">Assessments</TabsTrigger>{!campusProgress ? <TabsTrigger value="prepare-enrich">Prepare &amp; Enrich</TabsTrigger> : null}</TabsList></TabsListViewport><TabsContent value="overview"><CoupleOverviewTab detail={detail} context={context} />{intakeOrigin ? <div className="mt-4">{intakeOrigin}</div> : null}</TabsContent><TabsContent value="sessions-homework">{campusProgress ? <Card className="p-5"><p className="text-sm text-text-muted">{campusSessionSummary(campusProgress).label}: {campusSessionSummary(campusProgress).value}</p><p className="mt-2 text-sm text-text-muted">Homework: {homeworkCompletionLabel(campusProgress.homework)}</p></Card> : <CoupleSessionsTab sessionSummary={sessionSummary} canReopenHomework={canReopenHomework && !readOnlySupervisoryView && context?.mode === "admin"} />}</TabsContent><TabsContent value="assessments">{campusProgress ? <Card className="p-5"><p className="text-sm text-text-muted">{assessmentCompletionLabel(campusProgress.assessments)}</p></Card> : <CounselorAssessmentCards assessments={assessmentManagement?.assessments ?? []} canReadResults activeCaseSessionId={null} partnerOrder={detail.members.map(({ id, name, gender }) => ({ id, name, gender }))} showHeading={false} />}</TabsContent>{!campusProgress ? <TabsContent value="prepare-enrich">{prepareEnrich ? <PrepareEnrichAdminManager coupleGroupId={detail.id} counselingCaseId={prepareEnrich.counselingCaseId} documents={prepareEnrich.documents} /> : <Card className="p-5"><p className="text-sm text-text-muted">Document details are unavailable.</p></Card>}</TabsContent> : null}</Tabs></div></Card><aside className="min-w-0 space-y-4">{coupleCounselorPanel ?? (campusProgress ? <SummaryPanel label="Counselor" value={detail.counselorAssignment ?? "Not assigned"} /> : null)}{campusProgress ? <><SummaryPanel label={campusSessionSummary(campusProgress).label} value={campusSessionSummary(campusProgress).value} /><SummaryPanel label="Homework Completion" value={homeworkCompletionLabel(campusProgress.homework)} /><SummaryPanel label="Assessment Progress" value={assessmentCompletionLabel(campusProgress.assessments)} /></> : <><CurrentSessionSummary sessionSummary={sessionSummary} /><CoupleAssessmentProgress assessments={assessmentManagement?.assessments ?? null} /></>}{isSuperAdmin ? <Card className="overflow-hidden border-danger-strong/25 p-5"><h2 className="font-heading text-base font-bold text-danger-strong">Danger Zone</h2><TeamLifecycle groupId={detail.id} label={typeLabels[detail.type]} isSuperAdmin={isSuperAdmin} intakeRequestId={detail.intakeOrigin?.id} /></Card> : null}</aside></div>;
  }
  const memberPanel = detail.type !== "couples" ? <>
    <Card><DetailHeader detail={detail} context={context} compact /></Card>
    <Card className="min-w-0 overflow-hidden">
      <section className="@container p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2">
          <UsersRound className="size-5 text-brand-primary" aria-hidden="true" />
          <h2 className="font-heading text-xl font-bold text-text-primary">{memberTitle}</h2>
        </div>{context && !readOnlySupervisoryView ? <ReorderMembersButton groupId={detail.id} members={detail.members} /> : null}</div>
        <div className="mt-3 grid grid-cols-1 gap-3 @min-[32rem]:grid-cols-2">
          {detail.members.map((member) => <PeopleDetailMemberCard key={member.id} member={member} canRecover={context?.mode === "admin"} canResendInvitation={context?.mode === "admin" || canCampusLeadManageMember(context, member, detail.type)} canRecoverOnboarding={canCampusLeadManageMember(context, member, detail.type)} recoveryCampuses={context?.campuses ?? []} detailsEditor={readOnlySupervisoryView ? undefined : managedMemberEditor(detail, member, context)} />)}
        </div>
        {!readOnlySupervisoryView ? <TeamLifecycle groupId={detail.id} label={typeLabels[detail.type]} isSuperAdmin={isSuperAdmin} intakeRequestId={detail.intakeOrigin?.id} /> : null}
      </section>
      <ReadinessStrip detail={detail} />
    </Card>
  </> : <Card className="overflow-hidden"><DetailHeader detail={detail} context={context} /><section className="p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><UsersRound className="size-5 text-brand-primary" aria-hidden="true" /><h2 className="font-heading text-xl font-bold text-text-primary">{memberTitle}</h2></div></div><div className="mt-4 grid gap-4 md:grid-cols-2">{detail.members.map((member) => <PeopleDetailMemberCard key={member.id} member={member} showGender={detail.type === "couples"} canRecover={context?.mode === "admin"} canResendInvitation={context?.mode === "admin" || canCampusLeadManageMember(context, member, detail.type)} canRecoverOnboarding={canCampusLeadManageMember(context, member, detail.type)} recoveryCampuses={context?.campuses ?? []} detailsEditor={readOnlySupervisoryView ? undefined : managedMemberEditor(detail, member, context)} />)}</div>{!readOnlySupervisoryView ? <TeamLifecycle groupId={detail.id} label={typeLabels[detail.type]} isSuperAdmin={isSuperAdmin} intakeRequestId={detail.intakeOrigin?.id} /> : null}</section><ReadinessStrip detail={detail} /></Card>;
  return <div className={readOnlySupervisoryView ? "grid gap-6" : "grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]"}>
    {detail.type !== "couples" ? <div className="min-w-0 space-y-4">{memberPanel}{inlineProgressPanel}</div> : memberPanel}
    {!readOnlySupervisoryView ? <aside className="space-y-4">{intakeOrigin}{detail.type === "couples" ? <SummaryPanel label="Counseling Status" value={counselingStatusLabel(detail.counselingStatus, Boolean(detail.counselorAssignment), detail.operationalStatuses[0]?.label === "Awaiting Counselor Assignment") ?? "—"} /> : null}{detail.type === "couples" && context?.mode === "admin" && assessmentManagement ? <CounselorAssessmentCards assessments={assessmentManagement.assessments} canReadResults activeCaseSessionId={null} partnerOrder={detail.members.map(({ id, name, gender }) => ({ id, name, gender }))} /> : null}{directCouplesPanel}{counselorPanel}{counselorCouplesPanel}{assignedCouplesPanel}{coupleCounselorPanel}{prepareEnrich && detail.type === "couples" ? <PrepareEnrichAdminManager coupleGroupId={detail.id} counselingCaseId={prepareEnrich.counselingCaseId} documents={prepareEnrich.documents} /> : null}</aside> : null}
  </div>;
}

function ProfileDetail({ detail, context, isSuperAdmin }: { detail: Extract<PeopleDetail, { kind: "profile" }>; context: PeopleDetailActionContext | null; isSuperAdmin: boolean }) {
  return <Card className="overflow-hidden"><DetailHeader detail={detail} context={context} /><div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_280px]"><div><PeopleDetailMemberCard member={detail.member} canRecover={context?.mode === "admin"} canResendInvitation={context?.mode === "admin"} recoveryCampuses={context?.campuses ?? []} detailsEditor={context?.mode === "admin" && !detail.member.pending && (isSuperAdmin || !detail.member.roles.includes("super_admin")) ? <PartnerDetailsEditor coupleGroupId={detail.id} profileId={detail.member.id} firstName={detail.member.firstName} lastName={detail.member.lastName} phone={detail.member.phone} email={detail.member.email} gender={detail.member.gender} managed showGender={false} /> : undefined} />{context?.mode === "admin" ? <PersonLifecycle profileId={detail.id} active={detail.member.accountAccessState !== "deactivated"} isSuperAdmin={isSuperAdmin} /> : null}</div><aside className="space-y-4"><SummaryPanel label="Profile Type" value={typeLabels[detail.type]} /><SummaryPanel label="Campus" value={detail.campus ?? "Campus not assigned"} /><SummaryPanel label="Last Updated" value={dateLabel(detail.updatedAt)} /></aside></div></Card>;
}

export function PeopleDetailPage({ detail, context, hierarchy = null, breadcrumbs, trail, isSuperAdmin = false, prepareEnrich = null, assessmentManagement = null, sessionSummary = null, canReopenHomework = false, readOnlySupervisoryView = false, oversightProgress = null, oversightChildren = [], oversightProgressDetails = null, campusProgress = null }: { detail: PeopleDetail; context: PeopleDetailActionContext | null; hierarchy?: OperationalHierarchy | null; breadcrumbs: PeopleBreadcrumb[]; trail: string[]; isSuperAdmin?: boolean; prepareEnrich?: { counselingCaseId: string | null; documents: PrepareEnrichDocument[] } | null; assessmentManagement?: { assessments: CounselorAssessment[] } | null; sessionSummary?: CounselingSessionCard | null; canReopenHomework?: boolean; campusProgress?: CoupleOversightProgress | null; readOnlySupervisoryView?: boolean; oversightProgress?: CounselingOversightProgress[] | null; oversightChildren?: OversightTeamNode[]; oversightProgressDetails?: CounselingProgressDetail[] | null }) {
  const canViewHierarchy = hierarchy && detail.kind === "group" && ["campus_leads", "coaches", "counselors"].includes(detail.type);
  return <PageContainer className="min-w-0"><PeopleBreadcrumbs items={breadcrumbs} />{canViewHierarchy ? <div className="mb-4 flex justify-end"><OperationalHierarchyDialog hierarchy={hierarchy} currentId={detail.id} /></div> : null}{detail.kind === "group" ? <GroupDetail detail={detail} context={context} trail={trail} isSuperAdmin={isSuperAdmin} prepareEnrich={prepareEnrich} assessmentManagement={assessmentManagement} sessionSummary={sessionSummary} canReopenHomework={canReopenHomework} campusProgress={campusProgress} intakeReturnTo={`/people/${detail.id}?returnTo=${encodeURIComponent(breadcrumbs[0]?.href ?? "/people")}`} readOnlySupervisoryView={readOnlySupervisoryView} oversightProgress={oversightProgress} oversightChildren={oversightChildren} oversightProgressDetails={oversightProgressDetails} /> : <ProfileDetail detail={detail} context={context} isSuperAdmin={isSuperAdmin} />}</PageContainer>;
}
