import { describe, expect, it, vi } from "vitest";
import { inAppNotificationTopics } from "./in-app-notification-topics";
import { IN_APP_NOTIFICATION_REALTIME_EVENT, subscribeToInAppNotifications } from "./in-app-notification-realtime";

describe("recipient in-app notification Realtime", () => {
  it("preserves the homework insert subscription for the authenticated recipient", () => {
    const handlers: Array<(payload: { new: { recipient_profile_id: string; notification_type: string } }) => void> = [];
    const on = vi.fn((_event: string, options: unknown, handler: (payload: { new: { recipient_profile_id: string; notification_type: string } }) => void) => {
      expect(options).toMatchObject({ event: "INSERT", schema: "public", table: "in_app_notifications", filter: "recipient_profile_id=eq.partner-a" });
      handlers.push(handler);
      return channel;
    });
    const subscribe = vi.fn(() => channel);
    const channel = { on, subscribe };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn().mockResolvedValue(undefined) };
    const refresh = vi.fn();
    vi.useFakeTimers();
    const dispose = subscribeToInAppNotifications({ profileId: "partner-a", client: client as never, refresh });

    handlers[0]({ new: { recipient_profile_id: "partner-b", notification_type: "homework_reopened" } });
    expect(refresh).not.toHaveBeenCalled();
    handlers[0]({ new: { recipient_profile_id: "partner-a", notification_type: "homework_reopened" } });
    vi.advanceTimersByTime(150);
    expect(refresh).toHaveBeenCalledOnce();
    dispose();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
    vi.useRealTimers();
  });

  it("invalidates the bell and unread count when the recipient's Homework completion notice arrives", () => {
    const handlers: Array<(payload: { new: { recipient_profile_id: string; notification_type: string } }) => void> = [];
    const channel = {
      on: vi.fn((_event: string, _options: unknown, handler: (payload: { new: { recipient_profile_id: string; notification_type: string } }) => void) => { handlers.push(handler); return channel; }),
      subscribe: vi.fn(() => channel),
    };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn().mockResolvedValue(undefined) };
    const refresh = vi.fn();
    vi.useFakeTimers();
    const dispose = subscribeToInAppNotifications({ profileId: "counselor-a", client: client as never, refresh });
    handlers[0]({ new: { recipient_profile_id: "counselor-b", notification_type: "homework_completed" } });
    expect(refresh).not.toHaveBeenCalled();
    handlers[0]({ new: { recipient_profile_id: "counselor-a", notification_type: "homework_completed" } });
    vi.advanceTimersByTime(150);
    expect(refresh).toHaveBeenCalledOnce();
    dispose();
    vi.useRealTimers();
  });

  it("uses existing private Admin or authorized Campus Lead topics for payload-minimal refreshes", () => {
    expect(inAppNotificationTopics({ roles: ["admin", "campus_lead"], campusIds: ["campus-a"] })).toEqual(["people:admin"]);
    expect(inAppNotificationTopics({ roles: ["super_admin"], campusIds: ["campus-a"] })).toEqual(["people:admin"]);
    expect(inAppNotificationTopics({ roles: ["campus_lead"], campusIds: ["campus-a", "campus-a", "campus-b"] })).toEqual([
      "people:campus:campus-a", "people:campus:campus-b",
    ]);
    expect(inAppNotificationTopics({ roles: ["coach"], campusIds: ["campus-a"] })).toEqual([]);

    const broadcastHandlers: Array<(payload: unknown) => void> = [];
    const channel = {
      on: vi.fn((_event: string, options: unknown, handler: (payload: unknown) => void) => {
        if (options && typeof options === "object" && "event" in options && options.event === IN_APP_NOTIFICATION_REALTIME_EVENT) broadcastHandlers.push(handler);
        return channel;
      }),
      subscribe: vi.fn(() => channel),
    };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn().mockResolvedValue(undefined) };
    const refresh = vi.fn();
    vi.useFakeTimers();
    const dispose = subscribeToInAppNotifications({ profileId: "lead-a", client: client as never, refresh, topics: ["people:campus:campus-a"], homeworkChanges: false });

    expect(client.channel).toHaveBeenCalledTimes(1);
    expect(client.channel).toHaveBeenCalledWith("people:campus:campus-a", { config: { private: true } });
    expect(broadcastHandlers).toHaveLength(1);
    broadcastHandlers[0]({ payload: { changed: true } });
    vi.advanceTimersByTime(150);
    expect(refresh).toHaveBeenCalledOnce();
    dispose();
    expect(client.removeChannel).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("adds one private notification topic scoped to the recipient profile", () => {
    expect(inAppNotificationTopics({ roles: ["coach"], profileId: "coach-a" })).toEqual([
      "people:notification:coach-a",
    ]);
    expect(inAppNotificationTopics({ roles: ["campus_lead"], campusIds: ["campus-a", "campus-a"], profileId: "lead-a" })).toEqual([
      "people:campus:campus-a",
      "people:notification:lead-a",
    ]);

    const channel = {
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn().mockResolvedValue(undefined) };
    const dispose = subscribeToInAppNotifications({
      profileId: "coach-a",
      client: client as never,
      refresh: vi.fn(),
      topics: ["people:notification:coach-a"],
      homeworkChanges: false,
    });
    expect(client.channel).toHaveBeenCalledWith("people:notification:coach-a", { config: { private: true } });
    dispose();
  });
});
