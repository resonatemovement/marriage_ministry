import { notFound, redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { PeopleDetailPage } from "@/features/people/people-detail-page";
import { getCurrentWorkspaceRelationshipDetail } from "@/features/counseling-sessions/workspace-queries";
import { PeopleTeamsRealtime } from "@/features/people/people-teams-realtime";
import { requireActiveWorkspace } from "@/lib/auth/session";

export default async function WorkspaceRelationshipDetailRoute({ params }: { params: Promise<{ teamId: string }> }) {
  const [{ teamId }, { identity, workspace }] = await Promise.all([params, requireActiveWorkspace("/workspace")]);
  if (workspace !== "coach" && workspace !== "counselor") redirect("/workspace");
  const detail = await getCurrentWorkspaceRelationshipDetail(workspace, teamId);
  if (!detail) notFound();

  const relatedRole = detail.type === "campus_leads" ? "Campus Leads" : detail.type === "coaches" ? "Assigned Coach" : "Counselors";
  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}>
    <PeopleTeamsRealtime teamIds={[detail.id]} campusIds={detail.campusId ? [detail.campusId] : []} />
    <PeopleDetailPage detail={detail} context={null} isSuperAdmin={false} readOnlySupervisoryView breadcrumbs={[
      { label: "Workspace", href: "/workspace" },
      { label: relatedRole },
      { label: detail.name, current: true },
    ]} trail={[]} />
  </WorkspaceShell>;
}
