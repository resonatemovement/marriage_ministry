import { createServerSupabaseClient } from "@/lib/supabase/server";

export type CoupleCampus = { campusId: string; name: string };

/** The database checks visibility before returning any Couple affiliations. */
export async function getAuthorizedCoupleCampuses(groupIds: readonly string[]) {
  const result = new Map<string, CoupleCampus[]>();
  if (!groupIds.length) return result;
  const client = await createServerSupabaseClient();
  const { data, error } = await (client as unknown as {
    rpc(name: "get_authorized_couple_campuses", args: { target_group_ids: string[] }): Promise<{
      data: { couple_group_id: string; campus_id: string; campus_name: string }[] | null;
      error: { message: string } | null;
    }>;
  }).rpc("get_authorized_couple_campuses", { target_group_ids: [...new Set(groupIds)] });
  if (error) throw new Error(`Couple campuses are unavailable: ${error.message}`);
  for (const row of data ?? []) result.set(row.couple_group_id, [...(result.get(row.couple_group_id) ?? []), { campusId: row.campus_id, name: row.campus_name }]);
  return result;
}

export function coupleCampusLabel(campuses: readonly CoupleCampus[]) {
  return [...new Set(campuses.map((campus) => campus.name))].join(" · ");
}
