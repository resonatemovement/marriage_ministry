"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  createRealtimeStatusHandler,
  startAuthReadyRealtimeSubscription,
  startFeatureRealtimeSubscription,
} from "@/features/counseling-sessions/auth-ready-realtime";
import { PEOPLE_ADMIN_TOPIC, PEOPLE_TEAMS_INVALIDATION_EVENT } from "./realtime-contract";

type PeopleTeamsRealtimeClient = {
  channel(name: string, options: RealtimeChannelOptions): RealtimeChannel;
  removeChannel(channel: RealtimeChannel): Promise<unknown>;
};

export const PEOPLE_TEAMS_REFRESH_DELAY_MS = 160;
export { PEOPLE_TEAMS_INVALIDATION_EVENT } from "./realtime-contract";
export const DASHBOARD_INVALIDATION_EVENT = "dashboard_invalidated";

export function peopleTeamsTopics({ adminList, teamIds, campusIds = [] }: {
  adminList?: boolean;
  teamIds?: readonly string[];
  campusIds?: readonly string[];
}) {
  if (adminList) return [PEOPLE_ADMIN_TOPIC];
  return [...new Set([
    ...(teamIds ?? []).filter(Boolean).map((id) => `people:team:${id}`),
    ...(campusIds ?? []).filter(Boolean).map((id) => `people:campus:${id}`),
  ])];
}

export function subscribeToPeopleTeams({ topics, client, refresh, refreshDelayMs = PEOPLE_TEAMS_REFRESH_DELAY_MS, dashboardInvalidation = false }: {
  topics: readonly string[];
  client: PeopleTeamsRealtimeClient;
  refresh: () => void;
  refreshDelayMs?: number;
  dashboardInvalidation?: boolean;
}) {
  let disposed = false;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  const channels: RealtimeChannel[] = [];
  const scheduleRefresh = () => {
    if (disposed || refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      if (!disposed) refresh();
    }, refreshDelayMs);
  };

  for (const topic of new Set(topics)) {
    const handleStatus = createRealtimeStatusHandler({ feature: "people_teams", scheduleRefresh });
    const channel = client.channel(topic, { config: { private: true } })
      .on("broadcast", { event: PEOPLE_TEAMS_INVALIDATION_EVENT }, scheduleRefresh);
    if (dashboardInvalidation) channel.on("broadcast", { event: DASHBOARD_INVALIDATION_EVENT }, scheduleRefresh);
    channel.subscribe((status, error) => {
        if (!disposed) handleStatus(status, error);
      });
    channels.push(channel);
  }

  return () => {
    disposed = true;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = null;
    channels.forEach((channel) => { void client.removeChannel(channel); });
  };
}

export function PeopleTeamsRealtime({ adminList = false, teamIds = [], campusIds = [], dashboardInvalidation = false }: {
  adminList?: boolean;
  teamIds?: readonly string[];
  campusIds?: readonly string[];
  dashboardInvalidation?: boolean;
}) {
  const router = useRouter();
  const topics = peopleTeamsTopics({ adminList, teamIds, campusIds });
  const topicKey = topics.join("|");

  useEffect(() => {
    if (!topicKey) return;
    return startFeatureRealtimeSubscription(() => {
      const client = createBrowserSupabaseClient();
      const subscription = startAuthReadyRealtimeSubscription({
        client,
        feature: "people_teams",
        subscribe: () => {
          return subscribeToPeopleTeams({
            topics,
            client,
            refresh: () => router.refresh(),
            dashboardInvalidation,
          });
        },
      });
      return subscription.dispose;
    });
    // topics are represented by the stable, deduplicated topicKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicKey, router, dashboardInvalidation]);

  return null;
}
