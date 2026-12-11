import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.generated";

export type CoupleReadContext = {
  caseId: string;
  client: SupabaseClient<Database>;
  isImpersonating: boolean;
  profileId: string;
};

async function impersonatedCoupleCaseId(client: SupabaseClient<Database>, profileId: string) {
  const { data: memberships, error: membershipError } = await client.from("group_members")
    .select("group_id").eq("profile_id", profileId).is("ended_at", null);
  if (membershipError) throw new Error("Couple Workspace is unavailable");
  const groupIds = [...new Set((memberships ?? []).map(({ group_id }) => group_id))];
  if (!groupIds.length) return null;

  const { data: groups, error: groupError } = await client.from("groups")
    .select("id").in("id", groupIds).eq("group_type", "couple").eq("active", true);
  if (groupError) throw new Error("Couple Workspace is unavailable");
  if (!groups || groups.length !== 1) return null;

  const groupId = groups[0].id;
  const [{ count, error: countError }, { data: cases, error: caseError }] = await Promise.all([
    client.from("group_members").select("profile_id", { count: "exact", head: true }).eq("group_id", groupId).is("ended_at", null),
    client.from("counseling_cases").select("id").eq("couple_group_id", groupId),
  ]);
  if (countError || caseError) throw new Error("Couple Workspace is unavailable");
  if (count !== 2 || !cases || cases.length !== 1) return null;
  return cases[0].id;
}

export async function getCoupleReadContext(profileId: string): Promise<CoupleReadContext | null> {
  const request = await getRequestIdentity();
  if (!request || request.effectiveIdentity.id !== profileId
    || request.effectiveIdentity.accountStage !== "active"
    || !request.effectiveIdentity.roles.includes("couple")) return null;

  if (request.isImpersonating) {
    // Keep the real Super Admin JWT on impersonated reads.  The effective
    // Couple is only a verified subject selector; it must not turn a
    // service-role client into the authorization context for application data.
    // Existing authenticated RLS policies authorize the actor and keep the
    // subsequent case/profile predicates scoped to the selected Couple.
    const client = await createServerSupabaseClient();
    const caseId = await impersonatedCoupleCaseId(client, profileId);
    return caseId ? { caseId, client, isImpersonating: true, profileId } : null;
  }

  const client = await createServerSupabaseClient();
  const { data, error } = await client.rpc("get_current_couple_case_team");
  if (error) throw new Error("Couple Workspace is unavailable");
  const caseId = data?.[0]?.counseling_case_id;
  return caseId ? { caseId, client, isImpersonating: false, profileId } : null;
}

export async function requireImpersonatedCoupleCase(caseId: string) {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return null;
  const context = await getCoupleReadContext(request.effectiveIdentity.id);
  return context?.caseId === caseId ? context : null;
}
