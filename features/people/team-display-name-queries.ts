import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { operationalTeamDisplayName } from "./types";

type TeamNameRow = Record<string, unknown> & { id?: unknown; name?: unknown };
type TeamNameQueryClient = {
  from(table: "groups"): {
    select(columns: string): {
      in(column: "id", values: string[]): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
    };
  };
};

/** Refreshes names only for team IDs already authorized by the calling data query. */
export async function getOperationalTeamDisplayNames(supabase: unknown, groupIds: readonly string[]) {
  const ids = [...new Set(groupIds)];
  if (!ids.length) return new Map<string, string>();
  const { data, error } = await (supabase as TeamNameQueryClient).from("groups")
    .select("id,name,group_type,group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email)),invitations(id,member_position,first_name,last_name,email,status)")
    .in("id", ids);
  if (error) return null;
  return new Map(((data ?? []) as unknown as TeamNameRow[]).flatMap((row) => {
    const name = operationalTeamDisplayName(row) ?? (typeof row.name === "string" ? row.name : null);
    return typeof row.id === "string" && name ? [[row.id, name] as const] : [];
  }));
}

export function hasResolvedOperationalTeamName(name: string | null | undefined): name is string {
  return typeof name === "string" && name.length > 0 && !/^Pending .+ Invitation$/.test(name);
}

// Same active campus and qualifying Lead membership as get_current_workspace_team_relationships.
// That RPC is caller-only, so directory readers use their own RLS-visible rows.
export async function getDirectoryCampusLeads(campusIds: string[]) {
  const byCampus = new Map<string, Map<string, string>>();
  if (!campusIds.length) return byCampus;
  const client = await createServerSupabaseClient();
  const { data, error } = await client.from("groups")
    .select("id,group_type,campus_id,campus:campuses(active),group_members(ended_at,member_position,profile:profiles(id,status,first_name,last_name,email,profile_roles!profile_roles_profile_id_fkey(role),campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at))),invitations(id,member_position,first_name,last_name,email,status)")
    .eq("group_type", "campus_lead_team" as "couple").eq("active", true).in("campus_id", [...new Set(campusIds)]);
  if (error) throw new Error("Campus Lead assignments are unavailable");
  // Generated types omit member_position. Keep the projection boundary local.
  type LeadRow = { id: string; campus_id: string; campus: { active: boolean } | null;
    group_members: { ended_at: string | null; profile: { status: string; profile_roles: { role: string }[];
      campus_lead_assignments: { campus_id: string; ended_at: string | null }[] } | null }[] };
  for (const team of (data ?? []) as unknown as LeadRow[]) {
    if (!team.campus_id || !team.campus?.active || !team.group_members.some(({ ended_at, profile }) =>
      ended_at === null && profile?.status === "active" && profile.profile_roles.some(({ role }) => role === "campus_lead") &&
      profile.campus_lead_assignments.some((scope) => scope.ended_at === null && scope.campus_id === team.campus_id)
    )) continue;
    const name = operationalTeamDisplayName(team);
    if (!name) continue;
    const leads = byCampus.get(team.campus_id) ?? new Map<string, string>();
    leads.set(team.id, name);
    byCampus.set(team.campus_id, leads);
  }
  return byCampus;
}

export function directoryLeadNames(byCampus: Map<string, Map<string, string>>, campuses: readonly string[]) {
  const leads = new Map(campuses.flatMap((id) => [...(byCampus.get(id) ?? [])]));
  return [...leads.values()].sort().join(", ") || null;
}
