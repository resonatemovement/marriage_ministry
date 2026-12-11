import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { CoupleAssessmentExperience } from "@/features/assessments/couple-experience";
import { getCoupleAssessment } from "@/features/assessments/couple-queries";
import { requireDefaultWorkspace } from "@/lib/auth/session";
import { parseAssessmentReturnContext } from "@/features/assessments/navigation";

export default async function CoupleAssessmentRoute({ params, searchParams }: { params: Promise<{ assignmentId: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const { identity } = await requireDefaultWorkspace("/workspace/assessments");
  if (!identity.roles.includes("couple")) redirect("/workspace");
  const [{ assignmentId }, query] = await Promise.all([params, searchParams]);
  const returnContext = parseAssessmentReturnContext(query.from);
  const assessment = await getCoupleAssessment(identity.id, assignmentId);
  if (!assessment) notFound();
  const activeHref = returnContext === "workspace" ? "/workspace" : "/workspace/assessments";
  return <WorkspaceShell workspace="couple" activeHref={activeHref} identity={identity}><CoupleAssessmentExperience key={`${assessment.assignmentId}-${assessment.status}-${assessment.attemptId ?? "none"}`} assessment={assessment} returnContext={returnContext} readOnly={identity.isImpersonating} /></WorkspaceShell>;
}
