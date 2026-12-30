import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { PeopleDetailPage } from "@/features/people/people-detail-page";
import { getPeopleDetailActionContext } from "@/features/people/detail-action-queries";
import { getCampusLeadCoupleDetail, getCampusLeadTeamDetail, getPeopleDetail } from "@/features/people/detail-queries";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { buildPeopleBreadcrumbs, parsePeopleTrail, validatePeopleReturnTo } from "@/features/people/breadcrumbs";
import { getOperationalHierarchy } from "@/features/people/operational-hierarchy-queries";
import { getAdminPrepareEnrichDocuments } from "@/features/prepare-enrich/server";
import { getCounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";
import { getOversightCounselorNodes } from "@/features/counseling-sessions/oversight-rail-queries";
import { validateTeamAvailabilityReturnTo } from "@/features/dashboard/team-availability";
import { getAdminOnboardingReadiness } from "@/features/onboarding/admin-readiness";
import type { PeopleBreadcrumb } from "@/features/people/breadcrumbs";
import type { PeopleDetailMember } from "@/features/people/detail-model";
import { getCounselorAssessmentManagement } from "@/features/assessments/counselor-management-queries";
import { orderCouplePartners } from "@/features/people/partner-order";
import { getCounselingSessionCard, getHomeworkReopenEligibility } from "@/features/counseling-sessions/queries";
import { getMeetingNotificationRows } from "@/features/notifications/meeting-notifications";
import { getCurrentCampusLeadTeamScope } from "@/features/counseling-sessions/workspace-queries";
import { PeopleTeamsRealtime } from "@/features/people/people-teams-realtime";
import { getCurrentCampusLeadOversight } from "@/features/campus-lead/oversight-queries";
import type { CounselingProgressDetail } from "@/features/counseling-sessions/oversight-progress";
import { coupleCampusLabel, getAuthorizedCoupleCampuses } from "@/features/people/couple-campuses";

async function withAdminOnboardingReadiness(member: PeopleDetailMember): Promise<PeopleDetailMember> {
  if (member.pending || member.accountAccessState !== "active_account" || member.onboardingComplete) return member;
  const readiness = await getAdminOnboardingReadiness(member.id);
  if (!readiness) return { ...member, onboardingReadinessVerified: false };
  return {
    ...member,
    onboardingMissing: readiness.missing,
    onboardingReadinessVerified: true,
    onboardingStateEligible: readiness.stateEligible,
    onboardingCompletionEligible: readiness.eligible,
  };
}

export default async function PeopleDetailRoute({ params, searchParams }: { params: Promise<{ recordId: string }>; searchParams: Promise<{ trail?: string; returnTo?: string; from?: string }> }) {
  const { recordId } = await params;
  const { trail: rawTrail, returnTo, from } = await searchParams;
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${recordId}`);
  const campusLeadOnly = !identity.workspaces.includes("admin") && identity.roles.includes("campus_lead");
  let isCampusLeadTeam = false;
  let oversightCouple: Awaited<ReturnType<typeof getCurrentCampusLeadOversight>>["rows"][number] | undefined;
  if (campusLeadOnly) {
    const scope = await getCurrentCampusLeadTeamScope();
    isCampusLeadTeam = [...scope.ownTeamIds, ...scope.coachTeamIds, ...scope.counselorTeamIds].includes(recordId);
    const oversight = isCampusLeadTeam ? null : await getCurrentCampusLeadOversight();
    oversightCouple = oversight?.rows.find((row) => row.couple_group_id === recordId);
    if (!isCampusLeadTeam && !oversightCouple) notFound();
  }
  const campusCouple = oversightCouple ? await getCampusLeadCoupleDetail(recordId) : null;
  let detail = campusCouple?.detail ?? await getPeopleDetail(recordId);
  if (campusLeadOnly && !identity.isImpersonating && isCampusLeadTeam && detail?.kind === "group") {
    detail = await getCampusLeadTeamDetail(recordId, detail);
  }
  if (!detail) notFound();
  if (detail.kind === "group" && detail.type === "couples" && !campusCouple) {
    const campuses = (await getAuthorizedCoupleCampuses([detail.id])).get(detail.id) ?? [];
    detail = { ...detail, campus: coupleCampusLabel(campuses) || detail.campus, campusIds: campuses.map((campus) => campus.campusId) };
  }
  const isAdmin = identity.workspaces.includes("admin");
  const workspace = isAdmin ? "admin" : "campus_lead";
  if (!identity.isImpersonating) {
    detail = detail.kind === "profile"
      ? { ...detail, member: await withAdminOnboardingReadiness(detail.member) }
      : { ...detail, members: await Promise.all(detail.members.map(withAdminOnboardingReadiness)) };
  }
  const trail = identity.isImpersonating ? [] : parsePeopleTrail(rawTrail, recordId);
  const parents = (await Promise.all(trail.map((id) => getPeopleDetail(id)))).filter((parent): parent is NonNullable<typeof parent> => Boolean(parent));
  const [context, hierarchy, prepareEnrich, oversightProgress, oversightChildren] = await Promise.all([
    identity.isImpersonating ? null : isAdmin ? getPeopleDetailActionContext(detail) : identity.workspaces.includes("campus_lead") ? getPeopleDetailActionContext(detail, "campus_lead") : null,
    isAdmin && detail.kind === "group" && ["campus_leads", "coaches", "counselors"].includes(detail.type) ? getOperationalHierarchy(detail.campusIds ?? (detail.campusId ? [detail.campusId] : [])) : null,
    isAdmin && detail.kind === "group" && detail.type === "couples" ? getAdminPrepareEnrichDocuments(detail.id) : null,
    detail.kind === "group" && detail.type !== "couples" ? getCounselingOversightProgress(detail.id) : null,
    detail.kind === "group" && detail.type === "coaches" ? getOversightCounselorNodes(detail.id, "people") : [],
  ]);
  const [assessmentManagement, sessionSummary, oversightProgressDetails] = await Promise.all([
    isAdmin && detail.kind === "group" && detail.type === "couples" && prepareEnrich?.counselingCaseId
      ? getCounselorAssessmentManagement(
        prepareEnrich.counselingCaseId,
        orderCouplePartners(detail.members.map(({ id, name, gender }) => ({ id, name, gender }))),
        true,
        null,
      )
      : null,
    isAdmin && detail.kind === "group" && detail.type === "couples" && prepareEnrich?.counselingCaseId
      ? getCounselingSessionCard(prepareEnrich.counselingCaseId, "admin")
      : null,
    !identity.isImpersonating && oversightProgress
      ? Promise.all(oversightProgress.filter((progress) => progress.teamId === detail.id).map(async (progress): Promise<CounselingProgressDetail> => {
        const session = await getCounselingSessionCard(progress.caseId, workspace).catch(() => {
          console.error("Team profile session summary unavailable", { caseId: progress.caseId });
          return null;
        });
        // The regular case loader enforces workspace access. Recheck the owner in case the assignment changed.
        if (!session || session.team.counselor?.id !== detail.id) {
          return { progress, session: null, assessments: null, meetingNotifications: [] };
        }
        const [assessmentManagementForCase, meetingNotifications] = await Promise.all([
          getCounselorAssessmentManagement(progress.caseId, orderCouplePartners(session.partners.map(({ id, name, gender }) => ({ id, name, gender }))), true, null)
            .catch(() => null),
          session.state.meeting ? getMeetingNotificationRows(progress.caseId, session.state.meeting.id) : Promise.resolve([]),
        ]);
        return { progress, session, assessments: assessmentManagementForCase?.assessments ?? null, meetingNotifications };
      }))
      : null,
  ]);
  const canReopenHomework = !identity.isImpersonating && context?.mode === "admin" && sessionSummary
    ? await getHomeworkReopenEligibility(sessionSummary.caseId)
    : false;
  const availabilityTrail: PeopleBreadcrumb[] | null = from === "team-availability" && detail.kind === "group" && detail.type !== "couples"
    ? [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Team Availability", href: validateTeamAvailabilityReturnTo(returnTo) },
      { label: detail.name, current: true },
    ]
    : null;

  return <WorkspaceShell workspace={workspace} activeHref="/people" identity={identity}>{!identity.isImpersonating && campusLeadOnly && detail.kind === "group" && detail.campusId ? <PeopleTeamsRealtime campusIds={detail.campusIds ?? [detail.campusId]} /> : detail.kind === "group" && ["campus_leads", "coaches", "counselors"].includes(detail.type) && !identity.isImpersonating ? <PeopleTeamsRealtime teamIds={[detail.id]} campusIds={context ? [detail.campusId ?? ""] : []} /> : null}<PeopleDetailPage detail={detail} context={context} hierarchy={hierarchy} breadcrumbs={availabilityTrail ?? buildPeopleBreadcrumbs(detail, parents, trail, validatePeopleReturnTo(returnTo))} trail={[...trail, recordId]} isSuperAdmin={identity.roles.includes("super_admin")} readOnlySupervisoryView={identity.isImpersonating} prepareEnrich={prepareEnrich} assessmentManagement={assessmentManagement} sessionSummary={sessionSummary} canReopenHomework={canReopenHomework} campusProgress={campusCouple?.progress ?? null} oversightProgress={oversightProgress} oversightChildren={oversightChildren} oversightProgressDetails={oversightProgressDetails} /></WorkspaceShell>;
}
