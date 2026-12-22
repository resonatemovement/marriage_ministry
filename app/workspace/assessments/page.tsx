import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { AssessmentList } from "@/features/assessments/couple-experience";
import { getCurrentCoupleAssessmentSummaries } from "@/features/assessments/couple-queries";
import { requireDefaultWorkspace } from "@/lib/auth/session";

import { PageContainer } from "@/components/layout/page-container";

export default async function CoupleAssessmentsRoute() {
  const { identity } = await requireDefaultWorkspace("/workspace/assessments");
  if (!identity.roles.includes("couple")) redirect("/workspace");
  const assessments = await getCurrentCoupleAssessmentSummaries(identity.id);
  return <WorkspaceShell workspace="couple" activeHref="/workspace/assessments" identity={identity}><PageContainer className="space-y-5" width="standard"><header><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Couple Workspace</p><h1 className="font-heading mt-1 text-3xl font-bold text-text-primary">Assessments</h1><p className="mt-2 text-sm text-text-muted">{identity.isImpersonating ? "Review the selected user's assigned Assessments in read-only mode." : "Complete your assigned Assessments privately at your own pace."}</p></header><AssessmentList assessments={assessments} returnContext="assessments" readOnly={identity.isImpersonating} /></PageContainer></WorkspaceShell>;
}
