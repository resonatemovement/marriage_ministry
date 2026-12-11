import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { SubmittedHomeworkReviewPage } from "@/features/counseling-sessions/submitted-homework-review-page";
import { getCounselingSessionCard, getCounselorSubmittedHomeworkReview } from "@/features/counseling-sessions/queries";
import { getViewAsCounselorSubmittedHomeworkReview } from "@/features/counseling-sessions/view-as-homework-review";
import { getImpersonatedCampusLeadCaseAccess } from "@/features/counseling-sessions/view-as-scope";
import { requireActiveWorkspace } from "@/lib/auth/session";

const counselingWorkspaces = ["campus_lead", "coach", "counselor"] as const;

export default async function SubmittedHomeworkReviewRoute({ params }: { params: Promise<{ caseId: string; progressId: string }> }) {
  const { caseId, progressId } = await params;
  const { identity, workspace } = await requireActiveWorkspace(`/workspace/cases/${caseId}/homework/${progressId}`);
  if (!counselingWorkspaces.includes(workspace as typeof counselingWorkspaces[number])) redirect("/workspace");
  if (workspace === "campus_lead" && identity.isImpersonating && (await getImpersonatedCampusLeadCaseAccess(caseId))?.kind !== "direct") notFound();

  const card = await getCounselingSessionCard(caseId, workspace);
  if (!card) notFound();
  const review = identity.isImpersonating
    ? await getViewAsCounselorSubmittedHomeworkReview(progressId, caseId)
    : await getCounselorSubmittedHomeworkReview(progressId);
  if (!review || review.caseId !== caseId) notFound();
  const partner = card.partners.find(({ id }) => id === review.profileId);
  if (!partner) notFound();
  const partnerName = partner.firstName?.trim() || partner.name;

  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}>
    <SubmittedHomeworkReviewPage review={review} partnerName={partnerName} />
  </WorkspaceShell>;
}
