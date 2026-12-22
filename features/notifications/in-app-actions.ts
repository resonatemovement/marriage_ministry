"use server";

import { revalidatePath } from "next/cache";

import { requireOneOfRoles } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { assertViewAsWritesAllowed } from "@/features/auth/view-as-context";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { getInAppNotificationPage, type InAppNotificationCursor } from "./in-app-queries";

export async function loadMyInAppNotificationPage(cursor?: InAppNotificationCursor | null, limit = 20) {
  await requireOneOfRoles(["couple", "admin", "super_admin", "campus_lead"], "/dashboard");
  const request = await getRequestIdentity();
  if (!request) return { success: false as const, error: "Notification history could not be loaded. Try again." };
  if (request.isImpersonating && !request.effectiveIdentity.roles.includes("couple")) {
    return { success: false as const, error: "Notification history could not be loaded. Try again." };
  }
  try {
    return { success: true as const, page: await getInAppNotificationPage(request.effectiveIdentity.id, { cursor, limit }) };
  } catch {
    return { success: false as const, error: "Notification history could not be loaded. Try again." };
  }
}

export async function markInAppNotificationRead(notificationId: string) {
  await assertViewAsWritesAllowed();
  await requireOneOfRoles(["couple", "admin", "super_admin", "campus_lead"], "/dashboard");
  if (!notificationId) return { success: false };
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("mark_in_app_notification_read", { target_notification_id: notificationId });
  if (error) return { success: false };
  revalidatePath("/workspace");
  revalidatePath("/dashboard");
  return { success: data === true };
}

export async function markAllInAppNotificationsRead() {
  await assertViewAsWritesAllowed();
  await requireOneOfRoles(["couple", "admin", "super_admin", "campus_lead"], "/dashboard");
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("mark_all_in_app_notifications_read");
  if (error) return { success: false, updated: 0 };
  revalidatePath("/workspace");
  revalidatePath("/dashboard");
  return { success: typeof data === "number" && data >= 0, updated: typeof data === "number" ? data : 0 };
}
