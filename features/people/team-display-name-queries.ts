import "server-only";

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
    .select("id,name,group_type,group_members(ended_at,profile:profiles(first_name,last_name,email)),invitations(first_name,last_name,email,status)")
    .in("id", ids);
  if (error) return null;
  return new Map(((data ?? []) as unknown as TeamNameRow[]).flatMap((row) => {
    const name = operationalTeamDisplayName(row) ?? (typeof row.name === "string" ? row.name : null);
    return typeof row.id === "string" && name ? [[row.id, name] as const] : [];
  }));
}
