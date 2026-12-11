import "server-only";

import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCounselorCaseScope, getCurrentCampusLeadTeamScope, getCurrentCoachCaseScope } from "./workspace-queries";

/** Direct care may open the full Case page; supervised care uses the existing summary route. */
export async function getImpersonatedCampusLeadCaseAccess(caseId: string): Promise<{ kind: "direct" | "supervisory"; teamId: string } | null> {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating || request.effectiveIdentity.accountStage !== "active" || !request.effectiveIdentity.roles.includes("campus_lead")) return null;
  const scope = await getCurrentCampusLeadTeamScope();
  const allowed = [...scope.ownTeamIds, ...scope.coachTeamIds, ...scope.counselorTeamIds];
  if (!scope.ownTeamIds.length || !allowed.length) return null;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("case_assignments")
    .select("assigned_group_id")
    .eq("counseling_case_id", caseId)
    .eq("assignment_type", "counselor")
    .is("ended_at", null)
    .in("assigned_group_id", allowed);
  if (error) throw new Error("Workspace Case assignments are unavailable");
  const teamId = data?.[0]?.assigned_group_id;
  if (!teamId) return null;
  return { kind: scope.ownTeamIds.includes(teamId) ? "direct" : "supervisory", teamId };
}

/** Resolves a Counselor allowlist only from the validated signed View As target. */
export async function getImpersonatedCounselorCaseScope() {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating || !request.effectiveIdentity.roles.includes("counselor")) return null;
  return getCounselorCaseScope(request.effectiveIdentity.id);
}

/** Resolves only the selected Coach's active-team and supervised-team Case allowlist. */
export async function getImpersonatedCoachCaseScope() {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating || !request.effectiveIdentity.roles.includes("coach")) return null;
  return getCurrentCoachCaseScope();
}

/** Returns false on an empty assignment scope; lookup errors propagate and fail closed. */
export async function isCaseInImpersonatedCounselorScope(caseId: string) {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return true;
  if (request.effectiveIdentity.roles.includes("campus_lead")) return (await getImpersonatedCampusLeadCaseAccess(caseId))?.kind === "direct";
  if (request.effectiveIdentity.roles.includes("coach")) return (await getCurrentCoachCaseScope()).caseIds.includes(caseId);
  if (!request.effectiveIdentity.roles.includes("counselor")) return false;
  const scope = await getCounselorCaseScope(request.effectiveIdentity.id);
  return scope.caseIds.includes(caseId);
}

export async function isCaseInImpersonatedCoachScope(caseId: string) {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return true;
  if (!request.effectiveIdentity.roles.includes("coach")) return false;
  const scope = await getCurrentCoachCaseScope();
  return scope.caseIds.includes(caseId);
}

/** Resolves a direct Session URL to its parent Case before applying the Counselor allowlist. */
export async function isCaseSessionInImpersonatedCounselorScope(caseSessionId: string) {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return true;
  if (request.effectiveIdentity.roles.includes("campus_lead")) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.from("case_sessions")
      .select("counseling_case_id").eq("id", caseSessionId).maybeSingle();
    return !error && !!data && (await getImpersonatedCampusLeadCaseAccess(data.counseling_case_id))?.kind === "direct";
  }
  if (!request.effectiveIdentity.roles.includes("counselor")) return false;
  const scope = await getCounselorCaseScope(request.effectiveIdentity.id);
  if (!scope.caseIds.length) return false;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("case_sessions")
    .select("counseling_case_id")
    .eq("id", caseSessionId)
    .maybeSingle();
  if (error || !data) return false;
  return scope.caseIds.includes(data.counseling_case_id);
}

export async function isCaseSessionInImpersonatedCoachScope(caseSessionId: string) {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return true;
  if (!request.effectiveIdentity.roles.includes("coach")) return false;
  const scope = await getCurrentCoachCaseScope();
  if (!scope.caseIds.length) return false;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("case_sessions")
    .select("counseling_case_id")
    .eq("id", caseSessionId)
    .maybeSingle();
  if (error || !data) return false;
  return scope.caseIds.includes(data.counseling_case_id);
}
