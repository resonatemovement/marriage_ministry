"use server";

import { revalidatePath } from "next/cache";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";

export async function reorderTeamMembers(formData: FormData): Promise<{ success: true } | { error: string }> {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/people");
  const blocked = await viewAsWriteBlockMessage();
  if (blocked) return { error: blocked };
  const groupId = String(formData.get("groupId") ?? "");
  const expected = [String(formData.get("expectedFirst") ?? ""), String(formData.get("expectedSecond") ?? "")];
  const ordered = [String(formData.get("first") ?? ""), String(formData.get("second") ?? "")];
  if (!groupId || expected.some((id) => !id) || ordered.some((id) => !id) || expected[0] === expected[1]
    || ordered[0] === ordered[1] || [...expected].sort().join() !== [...ordered].sort().join() || expected.join() === ordered.join()) {
    return { error: "Choose a changed order for both team members." };
  }
  const client = (await createServerSupabaseClient()) as unknown as { rpc(name: "reorder_staff_team_members", args: { target_group_id: string; expected_member_keys: string[]; ordered_member_keys: string[] }): Promise<{ data: boolean | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("reorder_staff_team_members", { target_group_id: groupId, expected_member_keys: expected, ordered_member_keys: ordered });
  if (error || data !== true) return { error: error?.message.includes("order changed") ? "Team order changed. Refresh and try again." : "Team members could not be reordered." };
  revalidatePath(`/people/${groupId}`);
  revalidatePath("/people");
  return { success: true };
}
