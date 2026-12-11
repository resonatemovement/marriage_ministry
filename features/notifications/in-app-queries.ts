import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { getCoupleReadContext } from "@/features/couple-workspace/read-context";
import type { InAppNotification } from "./in-app-notification-menu";

export async function getInAppNotifications(recipientProfileId: string): Promise<InAppNotification[]> {
  const request = await getRequestIdentity();
  const coupleContext = request?.isImpersonating ? await getCoupleReadContext(recipientProfileId) : null;
  if (request?.isImpersonating && !coupleContext) return [];
  const supabase = coupleContext?.client ?? await createServerSupabaseClient();
  const { data, error } = await supabase.from("in_app_notifications")
    .select("id,notification_type,title,message,case_session_id,created_at,read_at")
    .eq("recipient_profile_id", recipientProfileId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) {
    console.error("In-app notifications could not be loaded.", `code=${error.code ?? "unknown"}`, `message=${error.message ?? "unknown"}`);
    if (error.code === "42501" || error.code === "PGRST301") throw new Error("Notifications are unavailable due to an authorization failure.");
    return [];
  }
  return data ?? [];
}
