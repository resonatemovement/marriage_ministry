import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { CounselingCoupleDetailPage } from "@/features/counseling-sessions/couple-detail-page";
import { getCounselingSessionCard, getHomeworkReopenEligibility } from "@/features/counseling-sessions/queries";
import { requireActiveWorkspace } from "@/lib/auth/session";
import { getCounselorPrepareEnrichDocument } from "@/features/prepare-enrich/server";
import { getCounselorAssessmentManagement } from "@/features/assessments/counselor-management-queries";
import { isDevCounselingProject } from "@/features/counseling-sessions/dev-reset";
import { getMeetingNotificationRows } from "@/features/notifications/meeting-notifications";
import { getCurrentCoachCaseScope } from "@/features/counseling-sessions/workspace-queries";
import { getCaseSessionCounselorMaterialSnapshot } from "@/features/counseling-sessions/counselor-material-query";
import { shouldLoadCounselorMaterialSnapshot } from "@/features/counseling-sessions/counselor-material-policy";
import { getImpersonatedCampusLeadCaseAccess } from "@/features/counseling-sessions/view-as-scope";

const counselingWorkspaces = ["campus_lead", "coach", "counselor"] as const;

export default async function CounselingCaseDetailRoute({ params, searchParams }: {
  params: Promise<{ caseId: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { caseId } = await params;
  const { tab } = await searchParams ?? {};
  const defaultTab = tab === "homework" ? "homework" : "session";
  const { identity, workspace } = await requireActiveWorkspace(`/workspace/cases/${caseId}`);
  const isAdmin = identity.roles.some((role) => role === "admin" || role === "super_admin");
  const canResetCounselingJourney = identity.roles.includes("super_admin") && isDevCounselingProject();
  if (!isAdmin && !counselingWorkspaces.includes(workspace as typeof counselingWorkspaces[number])) redirect("/workspace");
  if (workspace === "campus_lead" && identity.isImpersonating && (await getImpersonatedCampusLeadCaseAccess(caseId))?.kind !== "direct") notFound();
  const card = await getCounselingSessionCard(caseId, workspace);
  if (!card) notFound();
  const activeCaseSession = card.state.caseSession;
  const counselorMaterialSnapshot = activeCaseSession
    && shouldLoadCounselorMaterialSnapshot(identity.roles, workspace, activeCaseSession.status)
    ? await getCaseSessionCounselorMaterialSnapshot(activeCaseSession.id)
    : undefined;
  const coachScope = workspace === "coach" ? await getCurrentCoachCaseScope() : null;
  const canManageAssessments = isAdmin || workspace === "counselor";
  const canReadAssessmentResults = isAdmin || counselingWorkspaces.includes(workspace as typeof counselingWorkspaces[number]);
  const [prepareEnrich, assessmentManagement] = await Promise.all([
    getCounselorPrepareEnrichDocument(caseId),
    canReadAssessmentResults ? getCounselorAssessmentManagement(caseId, card.partners.map(({ id, name }) => ({ id, name })), canReadAssessmentResults, identity.roles.includes("counselor") ? identity.id : null) : Promise.resolve(null),
  ]);
  const meetingNotifications = card.state.meeting ? await getMeetingNotificationRows(caseId, card.state.meeting.id) : [];
  const canReopenHomework = await getHomeworkReopenEligibility(caseId);
  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}><CounselingCoupleDetailPage card={card} prepareEnrich={prepareEnrich} assessmentManagement={assessmentManagement} assessmentPartnerOrder={card.partners.map(({ id, name, gender }) => ({ id, name, gender: gender ?? null }))} canManageAssessmentSchedule={canManageAssessments} canManageAssessmentPreference={identity.roles.includes("counselor")} canReadAssessmentResults={canReadAssessmentResults} isAdmin={isAdmin} canReopenHomework={canReopenHomework} canResetCounselingJourney={canResetCounselingJourney} meetingNotifications={meetingNotifications} showCoupleContactLink={workspace !== "coach" || coachScope?.coupleContactCaseIds.includes(caseId) === true} readOnly={identity.isImpersonating} counselorMaterialSnapshot={counselorMaterialSnapshot} defaultTab={defaultTab} /></WorkspaceShell>;
}
