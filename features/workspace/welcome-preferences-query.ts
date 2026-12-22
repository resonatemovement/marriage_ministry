import "server-only";
import { getAuthenticatedIdentity } from "@/lib/auth/session";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { hasDismissedWelcome } from "./welcome-preferences";
import { eligibleWelcomeRole } from "./welcome-eligibility";
import type { WorkspaceId } from "@/lib/workspaces";

export async function getFirstLoginWelcome(workspace: WorkspaceId) {
  const identity = await getAuthenticatedIdentity();
  if (!identity || identity.accountStage !== "active" || identity.isImpersonating) return null;
  const context = await getRequestIdentity();
  if (context?.isImpersonating) return null;
  const client = await createServerSupabaseClient();
  const { data: profile, error } = await client.from("profiles").select("onboarding_completed_at").eq("id", identity.id).maybeSingle();
  if (error || !profile?.onboarding_completed_at) return null;
  let dismissed = false;
  try {
    dismissed = await hasDismissedWelcome(client, identity.id);
  } catch {
    // The prepared preference migration may not yet be present in a target environment.
    // Suppress the optional welcome card rather than breaking a workspace request.
    return null;
  }
  const role = eligibleWelcomeRole({ active: true, onboardingCompletedAt: profile.onboarding_completed_at, roles: identity.roles, dismissed }, workspace);
  if (!role) return null;
  return { firstName: identity.displayName.trim().split(/\s+/)[0] || "there", role };
}
