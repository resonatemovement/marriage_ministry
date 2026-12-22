import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { IntakeRequestReview } from "@/features/intake-requests/intake-pages";
import { getIntakeRequestDetail } from "@/features/intake-requests/queries";
import { getIntakeEmailNotificationRecipients } from "@/features/intake-requests/email-notification-data";
import { getIntakeCoupleInvitationStatuses } from "@/features/intake-requests/couple-invitation-data";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { intakeDetailBreadcrumbs } from "@/features/intake-requests/breadcrumbs";
import { coupleDisplayName } from "@/features/intake-requests/model";

export default async function IntakeRequestDetailRoute({ params, searchParams }: { params: Promise<{ requestId: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const [identity, { requestId }, { returnTo }] = await Promise.all([requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests"), params, searchParams]);
  const request = await getIntakeRequestDetail(requestId); if (!request) notFound();
  const emailRecipients = await getIntakeEmailNotificationRecipients(requestId); if (!emailRecipients) notFound();
  const isAdmin = identity.workspaces.includes("admin");
  const campusLeadOnly = !isAdmin && identity.roles.includes("campus_lead");
  const coupleInvitations = request.invitedGroupId
    && (isAdmin || campusLeadOnly)
    ? await getIntakeCoupleInvitationStatuses(requestId, request.invitedGroupId, request.people, campusLeadOnly)
    : null;
  const canCorrectStatus = identity.roles.includes("admin") || identity.roles.includes("super_admin") || identity.roles.includes("campus_lead");
  return <WorkspaceShell workspace={isAdmin ? "admin" : "campus_lead"} activeHref="/intake-requests" identity={identity}><IntakeRequestReview request={request} breadcrumbs={intakeDetailBreadcrumbs(coupleDisplayName(request.people), returnTo)} emailRecipients={emailRecipients} coupleInvitations={coupleInvitations} canManageIntake canInvite={isAdmin || identity.roles.includes("campus_lead")} canDeleteIntake={identity.roles.includes("super_admin")} canCorrectStatus={canCorrectStatus} /></WorkspaceShell>;
}
