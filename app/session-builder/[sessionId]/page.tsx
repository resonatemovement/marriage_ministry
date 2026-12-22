import { notFound } from "next/navigation";

import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { HomeworkBuilderContent } from "@/features/homework/homework-builder-content";
import { getHomeworkDraftForPreview, initializeHomeworkDraftForSession } from "@/features/homework/queries";
import { requireSessionBuilderAccess } from "@/features/session-builder/access";
import { SessionEditor } from "@/features/session-builder/session-editor";
import { getSession, getSessionMaterialBlocks, getSessions } from "@/features/session-builder/queries";
import { sessionWorkspaceFromSearch } from "@/features/session-builder/workspace";
import { hasAdministrativeAccess } from "@/lib/counseling/domain";
import { getCounselorMaterialDraft } from "@/features/session-builder/counselor-material-actions";
import { emptyCounselorMaterialState } from "@/features/session-builder/counselor-material-model";
import { userCanManageCounselorMaterial } from "@/features/counseling-sessions/counselor-material-policy";

import { PageContainer } from "@/components/layout/page-container";

export default async function SessionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const [{ sessionId }, query, access] = await Promise.all([
    params,
    searchParams,
    requireSessionBuilderAccess("/session-builder"),
  ]);
  const session = await getSession(sessionId);
  if (!session) notFound();
  const workspaceQuery = Array.isArray(query.workspace) ? query.workspace[0] : query.workspace;
  const activeWorkspace = sessionWorkspaceFromSearch(workspaceQuery);
  const canManageCounselorMaterial = userCanManageCounselorMaterial(access.identity.roles);
  if (activeWorkspace === "counselor-material" && !canManageCounselorMaterial) notFound();
  const homeworkDraftQuery = activeWorkspace === "homework"
    ? initializeHomeworkDraftForSession(session.id, session.status as "draft" | "published")
    : getHomeworkDraftForPreview(session.id, session.status as "draft" | "published");
  const [blocks, sessions, counselorMaterial, homeworkDraft] = await Promise.all([
    getSessionMaterialBlocks(session.id), getSessions(),
    canManageCounselorMaterial ? getCounselorMaterialDraft(session.id) : Promise.resolve(emptyCounselorMaterialState),
    homeworkDraftQuery,
  ]);

  const navigableSessions = sessions.filter((item) => item.status !== "archived" || item.id === session.id);
  if (!navigableSessions.some((item) => item.id === session.id)) {
    navigableSessions.push(session);
    navigableSessions.sort((left, right) => left.curriculumNumber - right.curriculumNumber);
  }

  return <WorkspaceShell workspace={access.workspace} activeHref="/session-builder" identity={access.identity}><PageContainer width="wide"><Breadcrumb className="mb-5"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink href="/session-builder">Session Builder</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>Session {session.curriculumNumber}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb><SessionEditor session={session} sessions={navigableSessions} blocks={blocks} activeWorkspace={activeWorkspace} canManageRecommendations={hasAdministrativeAccess(access.identity.roles)} canManageCounselorMaterial={canManageCounselorMaterial} counselorMaterial={counselorMaterial} homeworkDraft={homeworkDraft} homework={activeWorkspace === "homework" ? <HomeworkBuilderContent key={`homework-${session.id}`} result={homeworkDraft} /> : undefined} /></PageContainer></WorkspaceShell>;
}
