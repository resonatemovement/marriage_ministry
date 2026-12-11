import { notFound, redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { OversightCaseDetail } from "@/features/counseling-sessions/oversight-case-detail";
import { getCounselingOversightIdentity, getCounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";
import { getCurrentCoachCounselors } from "@/features/counseling-sessions/workspace-queries";
import { getCurrentCampusLeadTeamScope } from "@/features/counseling-sessions/workspace-queries";
import { requireActiveWorkspace } from "@/lib/auth/session";

const allowedWorkspaces = ["admin", "campus_lead", "coach"] as const;

export default async function CounselingOversightCaseRoute({ params }: { params: Promise<{ teamId: string; caseId: string }> }) {
  const { teamId, caseId } = await params;
  const { identity, workspace } = await requireActiveWorkspace(`/workspace/oversight/teams/${teamId}/cases/${caseId}`);
  if (!allowedWorkspaces.includes(workspace as typeof allowedWorkspaces[number])) redirect("/workspace");
  if (workspace === "campus_lead" && identity.isImpersonating) {
    const scope = await getCurrentCampusLeadTeamScope();
    if (![...scope.ownTeamIds, ...scope.coachTeamIds, ...scope.counselorTeamIds].includes(teamId)) notFound();
  }
  if (workspace === "coach" && !identity.roles.some((role) => role === "admin" || role === "super_admin")) {
    const counselors = await getCurrentCoachCounselors();
    if (!counselors.some((counselor) => counselor.id === teamId)) notFound();
  }
  const cases = await getCounselingOversightProgress(teamId);
  const item = cases.find((progress) => progress.caseId === caseId) ?? null;
  if (!item) notFound();
  const coupleIdentity = await getCounselingOversightIdentity(teamId, caseId);
  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}><OversightCaseDetail item={item} identity={coupleIdentity} /></WorkspaceShell>;
}
