"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel, RealtimeChannelOptions, RealtimePostgresInsertPayload } from "@supabase/supabase-js";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.generated";
import { createRealtimeStatusHandler, startAuthReadyRealtimeSubscription, startFeatureRealtimeSubscription } from "@/features/counseling-sessions/auth-ready-realtime";

type NotificationRow = Database["public"]["Tables"]["in_app_notifications"]["Row"];
type NotificationRealtimeClient = {
  channel(name: string, options?: RealtimeChannelOptions): RealtimeChannel;
  removeChannel(channel: RealtimeChannel): Promise<unknown>;
};

export const IN_APP_NOTIFICATION_REALTIME_EVENT = "in_app_notification_changed";

export function subscribeToInAppNotifications({ profileId, client, refresh, topics = [], homeworkChanges = true }: { profileId: string; client: NotificationRealtimeClient; refresh: () => void; topics?: readonly string[]; homeworkChanges?: boolean }) {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const channels: RealtimeChannel[] = [];
  const scheduleRefresh = () => {
    if (disposed || timer) return;
    timer = setTimeout(() => { timer = null; refresh(); }, 150);
  };
  if (homeworkChanges) {
    const onStatus = createRealtimeStatusHandler({ feature: "in_app_notifications", scheduleRefresh });
    const channel = client.channel(`in-app-notifications:${profileId}`)
      .on<NotificationRow>("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "in_app_notifications",
        filter: `recipient_profile_id=eq.${profileId}`,
      }, (payload: RealtimePostgresInsertPayload<NotificationRow>) => {
        if (payload.new.recipient_profile_id === profileId
          && (payload.new.notification_type === "homework_reopened" || payload.new.notification_type === "homework_completed")) scheduleRefresh();
      })
      .subscribe((status, error) => { if (!disposed) onStatus(status, error); });
    channels.push(channel);
  }
  for (const topic of new Set(topics)) {
    const onPrivateStatus = createRealtimeStatusHandler({ feature: "in_app_notifications", scheduleRefresh });
    const privateChannel = client.channel(topic, { config: { private: true } })
      .on("broadcast", { event: IN_APP_NOTIFICATION_REALTIME_EVENT }, scheduleRefresh)
      .subscribe((status, error) => { if (!disposed) onPrivateStatus(status, error); });
    channels.push(privateChannel);
  }
  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    timer = null;
    channels.forEach((activeChannel) => { void client.removeChannel(activeChannel); });
  };
}

export function InAppNotificationRealtime({ profileId, topics = [], homeworkChanges = true }: { profileId: string; topics?: readonly string[]; homeworkChanges?: boolean }) {
  const router = useRouter();
  const topicKey = topics.join("|");
  useEffect(() => startFeatureRealtimeSubscription(() => {
    const client = createBrowserSupabaseClient();
    const subscription = startAuthReadyRealtimeSubscription({
      client,
      feature: "in_app_notifications",
      subscribe: () => subscribeToInAppNotifications({ profileId, client, refresh: () => router.refresh(), topics: topicKey ? topicKey.split("|") : [], homeworkChanges }),
    });
    return subscription.dispose;
  }), [profileId, router, topicKey, homeworkChanges]);
  return null;
}
