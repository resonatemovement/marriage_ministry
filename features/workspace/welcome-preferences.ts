import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

export async function hasDismissedWelcome(client: Pick<SupabaseClient<Database>, "from">, profileId: string) {
  const typedClient = client as unknown as { from(table: "user_experience_preferences"): { select(columns: "welcome_dismissed_at"): { eq(column: "profile_id", value: string): { maybeSingle(): Promise<{ data: { welcome_dismissed_at: string | null } | null; error: { message: string } | null }> } } } };
  const result = await typedClient.from("user_experience_preferences").select("welcome_dismissed_at").eq("profile_id", profileId).maybeSingle();
  if (result.error) throw new Error("Welcome preference is unavailable");
  return Boolean(result.data?.welcome_dismissed_at);
}
