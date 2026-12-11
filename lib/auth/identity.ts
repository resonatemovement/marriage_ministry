import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { isAppRole, type AppRole } from "@/lib/counseling/domain";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.generated";
import {
  availableWorkspacesForRoles,
  type WorkspaceId,
} from "@/lib/workspaces";

export interface AuthenticatedIdentity {
  id: string;
  actorUserId: string;
  effectiveUserId: string;
  actorDisplayName: string;
  displayName: string;
  roles: AppRole[];
  workspaces: WorkspaceId[];
  onboardingRequired: boolean;
  accountStage: "invited" | "password_required" | "onboarding" | "active" | "unknown";
  isImpersonating: boolean;
}

type IdentityClient = Pick<SupabaseClient<Database>, "from">;

function displayName(profile: { first_name: string | null; last_name: string | null; email: string | null } | null) {
  return profile
    ? [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email || "Resonate member"
    : "Resonate member";
}

export async function loadIdentity(
  client: IdentityClient,
  profileId: string,
  actorUserId = profileId,
  actorDisplayName?: string,
): Promise<AuthenticatedIdentity> {
  const [{ data: profile, error: profileError }, { data: roleRows, error: rolesError }] = await Promise.all([
    client.from("profiles").select("first_name,last_name,email,status").eq("id", profileId).maybeSingle(),
    client.from("profile_roles").select("role").eq("profile_id", profileId),
  ]).catch(() => {
    throw new Error("Your account information could not be loaded. Please try again.");
  });
  if (profileError) throw new Error("Your profile could not be loaded. Please try again.");
  if (rolesError) throw new Error("Your account roles could not be loaded. Please try again.");

  const accountStage = profile?.status as AuthenticatedIdentity["accountStage"] | undefined;
  const resolvedDisplayName = displayName(profile);
  if (!profile || accountStage !== "active") {
    return {
      id: profileId,
      actorUserId,
      effectiveUserId: profileId,
      actorDisplayName: actorDisplayName ?? resolvedDisplayName,
      displayName: resolvedDisplayName,
      roles: [],
      workspaces: [],
      onboardingRequired: accountStage === "onboarding",
      accountStage: accountStage === "invited" || accountStage === "password_required" || accountStage === "onboarding" ? accountStage : "unknown",
      isImpersonating: actorUserId !== profileId,
    };
  }

  const roles = [...new Set((roleRows ?? []).map((row) => row.role).filter(isAppRole))];
  return {
    id: profileId,
    actorUserId,
    effectiveUserId: profileId,
    actorDisplayName: actorDisplayName ?? resolvedDisplayName,
    displayName: resolvedDisplayName,
    roles,
    workspaces: availableWorkspacesForRoles(roles).map((workspace) => workspace.id),
    onboardingRequired: false,
    accountStage: "active",
    isImpersonating: actorUserId !== profileId,
  };
}

export async function getActorIdentityContext() {
  const supabase = await createServerSupabaseClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims().catch(() => {
    throw new Error("Your session could not be verified. Please try again.");
  });
  if (claimsError) throw new Error("Your session could not be verified. Please try again.");
  const actorUserId = claims?.claims?.sub;
  const actorSessionId = claims?.claims?.session_id;
  if (typeof actorUserId !== "string") return null;

  return {
    actorSessionId: typeof actorSessionId === "string" ? actorSessionId : null,
    identity: await loadIdentity(supabase, actorUserId),
  };
}

export async function getActorAuthenticatedIdentity() {
  return (await getActorIdentityContext())?.identity ?? null;
}
