"use server";

import { redirect } from "next/navigation";

import { clearActiveWorkspace, setActiveWorkspace } from "@/lib/auth/active-workspace";
import { getActorIdentityContext } from "@/lib/auth/identity";
import {
  clearImpersonationCookie,
  createImpersonationCookieValue,
  isViewAsSigningConfigured,
  setImpersonationCookie,
} from "@/lib/auth/request-identity";
import { getAuthenticatedIdentity } from "@/lib/auth/session";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { operationalTeamDisplayName } from "@/features/people/types";
import { endCurrentViewAsDatabaseSession, startViewAsDatabaseSession } from "@/features/auth/view-as-session";

import { eligibleViewAsRoles, escapeViewAsSearchTerm, viewAsWorkspaceLabel, type ViewAsWorkspaceRole } from "./view-as-user";

export type ViewAsUserTarget = {
  id: string;
  displayName: string;
  email: string | null;
  workspaces: { role: ViewAsWorkspaceRole; label: string; teamName: string | null }[];
};

export type ViewAsUserSearchResult =
  | { status: "ok"; users: ViewAsUserTarget[] }
  | { status: "unauthorized" }
  | { status: "unavailable" };

const MAX_MATCHES_PER_QUERY = 30;
const MAX_RESULTS = 30;
const SEARCHABLE_TEAM_TYPES = ["couple", "coach_team", "counselor_team", "campus_lead_team"] as const;

type TeamSearchRow = {
  id: string;
  name: string;
  group_type: string;
  group_members?: { profile_id: string; ended_at: string | null; profile?: { first_name?: string | null; last_name?: string | null; email?: string | null } | null }[];
  invitations?: { first_name?: string | null; last_name?: string | null; email?: string | null; status?: string }[];
};

function workspaceRoleForTeamType(groupType: string): ViewAsWorkspaceRole | null {
  if (groupType === "couple") return "couple";
  if (groupType === "coach_team") return "coach";
  if (groupType === "counselor_team") return "counselor";
  if (groupType === "campus_lead_team") return "campus_lead";
  return null;
}

function teamMapKey(profileId: string, role: ViewAsWorkspaceRole) {
  return `${profileId}:${role}`;
}

export async function searchViewAsUsers(searchText: string): Promise<ViewAsUserSearchResult> {
  if (!isViewAsSigningConfigured()) return { status: "unavailable" };
  let identity;
  try {
    identity = await getAuthenticatedIdentity();
  } catch {
    return { status: "unavailable" };
  }
  if (!identity || identity.accountStage !== "active" || !identity.roles.includes("super_admin")) {
    return { status: "unauthorized" };
  }

  const query = typeof searchText === "string" ? searchText.trim().replace(/\s+/g, " ") : "";
  if (query.length < 2 || query.length > 100) return { status: "ok", users: [] };

  try {
    const supabase = await createServerSupabaseClient();
    const pattern = `%${escapeViewAsSearchTerm(query)}%`;
    const profileSelection = "id,first_name,last_name,email,status";
    const profileQueries = [
      supabase.from("profiles").select(profileSelection).eq("status", "active").ilike("first_name", pattern).limit(MAX_MATCHES_PER_QUERY),
      supabase.from("profiles").select(profileSelection).eq("status", "active").ilike("last_name", pattern).limit(MAX_MATCHES_PER_QUERY),
      supabase.from("profiles").select(profileSelection).eq("status", "active").ilike("email", pattern).limit(MAX_MATCHES_PER_QUERY),
    ];
    const nameParts = query.split(" ");
    if (nameParts.length > 1) {
      const first = `%${escapeViewAsSearchTerm(nameParts[0] ?? "")}%`;
      const last = `%${escapeViewAsSearchTerm(nameParts.at(-1) ?? "")}%`;
      profileQueries.push(
        supabase.from("profiles").select(profileSelection).eq("status", "active").ilike("first_name", first).ilike("last_name", last).limit(MAX_MATCHES_PER_QUERY),
      );
    }

    const teamNameQuery = supabase.from("groups")
      .select("id,name,group_type,group_members!inner(profile_id,ended_at)")
      .eq("active", true)
      .in("group_type", [...SEARCHABLE_TEAM_TYPES] as never[])
      .ilike("name", pattern)
      .is("group_members.ended_at", null)
      .limit(MAX_MATCHES_PER_QUERY);
    const [profileResults, teamNameResult] = await Promise.all([
      Promise.all(profileQueries),
      teamNameQuery,
    ]);
    if (profileResults.some(({ error }) => error) || teamNameResult.error) return { status: "unavailable" };

    const profiles = new Map<string, { id: string; first_name: string; last_name: string; email: string | null; status: string }>();
    for (const result of profileResults) {
      for (const profile of result.data ?? []) {
        if (profile.status === "active") profiles.set(profile.id, profile);
      }
    }
    const teamNameRows = (teamNameResult.data ?? []) as TeamSearchRow[];
    const teamSearchProfileIds = [...new Set(teamNameRows.flatMap((team) => (team.group_members ?? []).filter((member) => member.ended_at === null).map((member) => member.profile_id)))];
    const missingTeamProfileIds = teamSearchProfileIds.filter((profileId) => !profiles.has(profileId));
    if (missingTeamProfileIds.length) {
      const teamProfilesResult = await supabase.from("profiles")
        .select(profileSelection)
        .eq("status", "active")
        .in("id", missingTeamProfileIds);
      if (teamProfilesResult.error) return { status: "unavailable" };
      for (const profile of teamProfilesResult.data ?? []) {
        if (profile.status === "active") profiles.set(profile.id, profile);
      }
    }
    const profileIds = [...profiles.keys()];
    if (!profileIds.length) return { status: "ok", users: [] };

    const { data: roleRows, error: rolesError } = await supabase
      .from("profile_roles")
      .select("profile_id,role")
      .in("profile_id", profileIds);
    if (rolesError) return { status: "unavailable" };

    const rolesByProfile = new Map<string, string[]>();
    for (const row of roleRows ?? []) {
      rolesByProfile.set(row.profile_id, [...(rolesByProfile.get(row.profile_id) ?? []), row.role]);
    }

    const teamsResult = await supabase.from("groups")
      .select("id,name,group_type,group_members!inner(profile_id,ended_at,profile:profiles(first_name,last_name,email)),invitations(first_name,last_name,email,status)")
      .eq("active", true)
      .in("group_type", [...SEARCHABLE_TEAM_TYPES] as never[])
      .in("group_members.profile_id", profileIds)
      .is("group_members.ended_at", null);
    if (teamsResult.error) return { status: "unavailable" };
    const teamsByProfileRole = new Map<string, { id: string; name: string }[]>();
    for (const team of (teamsResult.data ?? []) as TeamSearchRow[]) {
      const role = workspaceRoleForTeamType(team.group_type);
      if (!role) continue;
      for (const member of team.group_members ?? []) {
        if (member.ended_at !== null || !profiles.has(member.profile_id)) continue;
        const key = teamMapKey(member.profile_id, role);
        const existing = teamsByProfileRole.get(key) ?? [];
        if (!existing.some(({ id }) => id === team.id)) teamsByProfileRole.set(key, [...existing, { id: team.id, name: operationalTeamDisplayName(team) ?? team.name }]);
      }
    }

    const users = [...profiles.values()].flatMap((profile) => {
      if (profile.id === identity.id) return [];
      const workspaces = eligibleViewAsRoles(rolesByProfile.get(profile.id) ?? []);
      if (!workspaces.length) return [];
      const individualName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || profile.email || "Resonate member";
      return [{
        id: profile.id,
        displayName: individualName,
        email: profile.email,
        workspaces: workspaces.map((role) => ({
          role,
          label: viewAsWorkspaceLabel(role),
          teamName: (teamsByProfileRole.get(teamMapKey(profile.id, role)) ?? []).map(({ name }) => name).join(" / ") || null,
        })),
      }];
    });
    users.sort((left, right) => left.displayName.localeCompare(right.displayName));
    return { status: "ok", users: users.slice(0, MAX_RESULTS) };
  } catch {
    return { status: "unavailable" };
  }
}

export async function startViewAsUser(formData: FormData) {
  const targetProfileId = formData.get("targetProfileId");
  const workspaceValue = formData.get("workspace");
  if (typeof targetProfileId !== "string" || !/^[0-9a-f-]{36}$/i.test(targetProfileId) || typeof workspaceValue !== "string" || !["couple", "coach", "counselor", "campus_lead"].includes(workspaceValue)) return;
  const workspace = workspaceValue as ViewAsWorkspaceRole;
  if (!isViewAsSigningConfigured()) return;

  const actor = await getActorIdentityContext();
  if (!actor?.actorSessionId
    || actor.identity.accountStage !== "active"
    || !actor.identity.roles.includes("super_admin")
    || actor.identity.id === targetProfileId) return;

  const service = createServiceRoleSupabaseClient();
  const [{ data: target, error: targetError }, { data: roles, error: rolesError }] = await Promise.all([
    service.from("profiles").select("id,status").eq("id", targetProfileId).maybeSingle(),
    service.from("profile_roles").select("role").eq("profile_id", targetProfileId),
  ]);
  const targetRoles = new Set((roles ?? []).map(({ role }) => role));
  if (targetError || rolesError || !target || target.status !== "active"
    || !targetRoles.has(workspace) || targetRoles.has("admin") || targetRoles.has("super_admin")) return;

  if (!await startViewAsDatabaseSession(target.id, workspace)) return;

  try {
    await setImpersonationCookie(createImpersonationCookieValue(actor.identity.id, actor.actorSessionId, target.id, workspace));
    await setActiveWorkspace(workspace);
  } catch {
    const sessionEnded = await endCurrentViewAsDatabaseSession().catch(() => false);
    if (!sessionEnded) {
      throw new Error("View As setup failed and its database session could not be ended. Please retry before continuing.");
    }
    await clearImpersonationCookie().catch(() => undefined);
    await clearActiveWorkspace().catch(() => undefined);
    return;
  }
  redirect("/workspace");
}

export async function endViewAsUser() {
  if (!await endCurrentViewAsDatabaseSession()) return;
  await clearImpersonationCookie();
  await clearActiveWorkspace();
  redirect("/dashboard");
}
