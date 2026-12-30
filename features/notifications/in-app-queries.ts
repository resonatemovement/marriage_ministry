import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { getCoupleReadContext } from "@/features/couple-workspace/read-context";
import type { Database } from "@/types/database.generated";

type GeneratedNotificationFeedItem = Database["public"]["Functions"]["list_in_app_notification_page"]["Returns"][number];

export type InAppNotificationFeedItem = Omit<GeneratedNotificationFeedItem,
  "notification_type" | "case_session_id" | "intake_request_id" | "read_at" | "requester_name" | "partner_name" | "campus_name" | "submitted_at" | "destination_href"
> & {
  notification_type: "homework_reopened" | "homework_completed" | "new_intake_request";
  case_session_id: string | null;
  intake_request_id: string | null;
  read_at: string | null;
  requester_name: string | null;
  partner_name: string | null;
  campus_name: string | null;
  submitted_at: string | null;
  destination_href: string | null;
};

export type InAppNotificationCursor = { createdAt: string; id: string };
export type InAppNotificationPage = { items: InAppNotificationFeedItem[]; nextCursor: InAppNotificationCursor | null };

async function notificationReadClient(recipientProfileId: string) {
  const request = await getRequestIdentity();
  if (!request || request.effectiveIdentity.id !== recipientProfileId) throw new Error("Notifications are unavailable.");
  if (request.isImpersonating) {
    if (!request.effectiveIdentity.roles.includes("couple")) throw new Error("Notifications are unavailable.");
    const coupleContext = await getCoupleReadContext(recipientProfileId);
    return coupleContext?.client ?? null;
  }
  return createServerSupabaseClient();
}

function notificationRpcError(error: { code?: string; message?: string }): never {
  console.error("In-app notification read model could not be loaded.", `code=${error.code ?? "unknown"}`, `message=${error.message ?? "unknown"}`);
  if (error.code === "42501" || error.code === "PGRST301") throw new Error("Notifications are unavailable due to an authorization failure.");
  throw new Error("Notifications are temporarily unavailable.");
}

export async function getInAppNotificationPage(
  recipientProfileId: string,
  options: { cursor?: InAppNotificationCursor | null; limit?: number } = {},
): Promise<InAppNotificationPage> {
  const limit = Math.max(1, Math.min(options.limit ?? 20, 50));
  const supabase = await notificationReadClient(recipientProfileId);
  if (!supabase) return { items: [], nextCursor: null };
  const { data, error } = await supabase.rpc("list_in_app_notification_page", {
    target_profile_id: recipientProfileId,
    target_before_created_at: options.cursor?.createdAt,
    target_before_id: options.cursor?.id,
    target_limit: limit,
  });
  if (error) notificationRpcError(error);
  const items: InAppNotificationFeedItem[] = (data ?? []).map((row) => ({
    ...row,
    notification_type: row.notification_type as InAppNotificationFeedItem["notification_type"],
    case_session_id: row.case_session_id ?? null,
    intake_request_id: row.intake_request_id ?? null,
    read_at: row.read_at ?? null,
    requester_name: row.requester_name ?? null,
    partner_name: row.partner_name ?? null,
    campus_name: row.campus_name ?? null,
    submitted_at: row.submitted_at ?? null,
    destination_href: row.destination_href ?? null,
  }));
  const lastItem = items.at(-1);
  return {
    items,
    nextCursor: items.length === limit && lastItem ? { createdAt: lastItem.created_at, id: lastItem.id } : null,
  };
}

export async function getInAppNotificationUnreadCount(recipientProfileId: string): Promise<number> {
  const supabase = await notificationReadClient(recipientProfileId);
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc("count_unread_in_app_notifications", { target_profile_id: recipientProfileId });
  if (error) notificationRpcError(error);
  const count = typeof data === "number" ? data : Number(data);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}
