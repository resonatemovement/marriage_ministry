import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { CoupleSessionView } from "@/features/couple-workspace/session-view";
import { getCoupleSessionViewData } from "@/features/couple-workspace/queries";
import { requireDefaultWorkspace } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getImpersonatedCampusLeadCaseAccess, isCaseInImpersonatedCoachScope, isCaseInImpersonatedCounselorScope } from "@/features/counseling-sessions/view-as-scope";

export default async function CoupleSessionRoute({ params, searchParams }: {
  params: Promise<{ caseSessionId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { caseSessionId } = await params;
  const { tab } = await searchParams;
  const { identity } = await requireDefaultWorkspace(`/workspace/sessions/${caseSessionId}`);
  if (identity.isImpersonating && identity.roles.includes("campus_lead")) {
    const supabase = await createServerSupabaseClient();
    const { data: sessionRow, error } = await supabase.from("case_sessions").select("counseling_case_id").eq("id", caseSessionId).maybeSingle();
    if (error || !sessionRow) notFound();
    const access = await getImpersonatedCampusLeadCaseAccess(sessionRow.counseling_case_id);
    if (!access) notFound();
    redirect(access.kind === "direct"
      ? `/workspace/cases/${sessionRow.counseling_case_id}`
      : `/workspace/oversight/teams/${access.teamId}/cases/${sessionRow.counseling_case_id}`);
  }
  if (identity.isImpersonating && (identity.roles.includes("counselor") || identity.roles.includes("coach"))) {
    const supabase = await createServerSupabaseClient();
    const { data: sessionRow, error } = await supabase.from("case_sessions").select("counseling_case_id").eq("id", caseSessionId).maybeSingle();
    const authorized = identity.roles.includes("coach")
      ? sessionRow && await isCaseInImpersonatedCoachScope(sessionRow.counseling_case_id)
      : sessionRow && await isCaseInImpersonatedCounselorScope(sessionRow.counseling_case_id);
    if (error || !sessionRow || !authorized) notFound();
    redirect(`/workspace/cases/${sessionRow.counseling_case_id}`);
  }
  if (!identity.roles.includes("couple")) redirect("/workspace");
  const session = await getCoupleSessionViewData(identity.id, caseSessionId);
  if (!session) notFound();
  const initialTab = tab === "homework" ? "homework" : "material";
  return <WorkspaceShell workspace="couple" activeHref="/workspace" identity={identity}><CoupleSessionView key={`${caseSessionId}-${initialTab}-${session.homework?.status ?? "none"}`} session={session} initialTab={initialTab} readOnly={identity.isImpersonating} /></WorkspaceShell>;
}
