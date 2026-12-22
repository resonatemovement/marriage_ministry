"use server";

import { requireDefaultWorkspace } from "@/lib/auth/session";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function dismissFirstLoginWelcome(): Promise<{ success: true } | { error: string }> {
  await requireDefaultWorkspace("/workspace");
  if (await viewAsWriteBlockMessage()) return { error: "Welcome preferences cannot be changed in View As." };
  const client = (await createServerSupabaseClient()) as unknown as { rpc(name: "dismiss_first_login_welcome"): Promise<{ data: boolean | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("dismiss_first_login_welcome");
  return !error && data === true ? { success: true } : { error: "Your welcome preference could not be saved." };
}
