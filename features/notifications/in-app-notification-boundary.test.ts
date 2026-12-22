import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shellSource = readFileSync(new URL("../../components/navigation/workspace-shell.tsx", import.meta.url), "utf8");
const topicSource = readFileSync(new URL("./in-app-notification-topics.ts", import.meta.url), "utf8");
const realtimeSource = readFileSync(new URL("./in-app-notification-realtime.tsx", import.meta.url), "utf8");
const menuSource = readFileSync(new URL("./in-app-notification-menu.tsx", import.meta.url), "utf8");
const actionsSource = readFileSync(new URL("./in-app-actions.ts", import.meta.url), "utf8");

describe("notification server/client module boundary", () => {
  it("imports pure topic resolution from the server-compatible utility", () => {
    expect(shellSource).toContain('from "@/features/notifications/in-app-notification-topics"');
    expect(shellSource).toContain('from "@/features/notifications/in-app-notification-realtime"');
    expect(shellSource).not.toContain('inAppNotificationTopics, InAppNotificationRealtime');
    expect(topicSource.trimStart()).not.toMatch(/^"use client"/);
  });

  it("keeps Realtime hooks and browser subscriptions behind the client boundary", () => {
    expect(realtimeSource.trimStart()).toMatch(/^"use client"/);
    expect(realtimeSource).toContain("createBrowserSupabaseClient");
    expect(realtimeSource).toContain("useEffect");
  });

  it("keeps server-only query types erased from the client menu and mutations behind server actions", () => {
    expect(menuSource).toContain('import type { InAppNotificationCursor, InAppNotificationFeedItem, InAppNotificationPage } from "./in-app-queries"');
    expect(menuSource).not.toContain('import { getInAppNotificationPage');
    expect(actionsSource.trimStart()).toMatch(/^"use server"/);
  });
});
