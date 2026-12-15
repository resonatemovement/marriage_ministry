import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { getCurrentCampusLeadCoaches } from "@/features/counseling-sessions/workspace-queries";
import { PeopleDetailPage } from "@/features/people/people-detail-page";
import { getSupervisedTeamDetail } from "@/features/people/detail-queries";
import { getCounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";
import { getOversightCounselorNodes } from "@/features/counseling-sessions/oversight-rail-queries";
import { PeopleTeamsRealtime } from "@/features/people/people-teams-realtime";
import { requireActiveWorkspace } from "@/lib/auth/session";

export default async function CounselingCoachDetailRoute({ params }: { params: Promise<{ coachId: string }> }) {
  const { coachId } = await params;
  const { identity, workspace } = await requireActiveWorkspace(`/workspace/coaches/${coachId}`);
  if (workspace !== "campus_lead") redirect("/workspace");

  const coaches = await getCurrentCampusLeadCoaches();
  if (!coaches.some((coach) => coach.id === coachId)) notFound();
  const detail = await getSupervisedTeamDetail(coachId, "coach_team");
  if (!detail || detail.kind !== "group" || detail.type !== "coaches") notFound();
  const [progress, counselorNodes] = await Promise.all([getCounselingOversightProgress(coachId), getOversightCounselorNodes(coachId, "people")]);

  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}><PeopleTeamsRealtime teamIds={[detail.id]} /><PeopleDetailPage detail={detail} context={null} isSuperAdmin={false} readOnlySupervisoryView oversightProgress={progress} oversightChildren={counselorNodes} breadcrumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Coaches" }, { label: detail.name, current: true }]} trail={[]} /></WorkspaceShell>;
}
