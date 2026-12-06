"use server";

import { getAuthenticatedIdentity } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

import { eligibleViewAsRoles, escapeViewAsSearchTerm, viewAsWorkspaceLabel, type ViewAsWorkspaceRole } from "./view-as-user";

export type ViewAsUserTarget = {
  id: string;
  displayName: string;
  email: string | null;
  workspaces: { role: ViewAsWorkspaceRole; label: string }[];
};

export type ViewAsUserSearchResult =
  | { status: "ok"; users: ViewAsUserTarget[] }
  | { status: "unauthorized" }
  | { status: "unavailable" };

const MAX_MATCHES_PER_QUERY = 30;
const MAX_RESULTS = 30;

export async function searchViewAsUsers(searchText: string): Promise<ViewAsUserSearchResult> {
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

    const profileResults = await Promise.all(profileQueries);
    if (profileResults.some(({ error }) => error)) return { status: "unavailable" };

    const profiles = new Map<string, { id: string; first_name: string; last_name: string; email: string | null; status: string }>();
    for (const result of profileResults) {
      for (const profile of result.data ?? []) {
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

    const users = [...profiles.values()].flatMap((profile) => {
      if (profile.id === identity.id) return [];
      const workspaces = eligibleViewAsRoles(rolesByProfile.get(profile.id) ?? []);
      if (!workspaces.length) return [];
      const displayName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || profile.email || "Resonate member";
      return [{
        id: profile.id,
        displayName,
        email: profile.email,
        workspaces: workspaces.map((role) => ({ role, label: viewAsWorkspaceLabel(role) })),
      }];
    });
    users.sort((left, right) => left.displayName.localeCompare(right.displayName));
    return { status: "ok", users: users.slice(0, MAX_RESULTS) };
  } catch {
    return { status: "unavailable" };
  }
}
