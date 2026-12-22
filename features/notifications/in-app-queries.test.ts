import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  identity: vi.fn(),
  serverClient: vi.fn(),
  coupleContext: vi.fn(),
  rpcData: null as unknown,
  rpcError: null as { code: string; message: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: state.serverClient }));
vi.mock("@/features/couple-workspace/read-context", () => ({ getCoupleReadContext: state.coupleContext }));

import { getInAppNotificationPage, getInAppNotificationUnreadCount } from "./in-app-queries";

function makeClient() {
  const rpc = vi.fn(async () => ({ data: state.rpcData, error: state.rpcError }));
  return { rpc };
}

describe("impersonated Couple notification reads", () => {
  beforeEach(() => {
    state.identity.mockReset();
    state.serverClient.mockReset();
    state.coupleContext.mockReset();
    state.rpcData = null;
    state.rpcError = null;
  });

  it("loads a bounded cursor page with the secure Intake projection and destination", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ effectiveIdentity: { id: "admin-a" }, isImpersonating: false });
    state.serverClient.mockResolvedValue(client);
    state.rpcData = [
      { id: "notification-1", notification_type: "new_intake_request", intake_request_id: "request-1", requester_name: "Avery Example", partner_name: "Blair Example", campus_name: "Hayward", destination_href: "/intake-requests/request-1", created_at: "2026-12-21T12:00:00Z" },
    ];

    const result = await getInAppNotificationPage("admin-a", { limit: 1 });
    expect(client.rpc).toHaveBeenCalledWith("list_in_app_notification_page", {
      target_profile_id: "admin-a", target_before_created_at: undefined, target_before_id: undefined, target_limit: 1,
    });
    expect(result.items[0]).toMatchObject({ requester_name: "Avery Example", partner_name: "Blair Example", campus_name: "Hayward", destination_href: "/intake-requests/request-1" });
    expect(result.nextCursor).toEqual({ createdAt: "2026-12-21T12:00:00Z", id: "notification-1" });
  });

  it("returns an accurate unread count and rejects another profile outside View As", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ effectiveIdentity: { id: "lead-a" }, isImpersonating: false });
    state.serverClient.mockResolvedValue(client);
    state.rpcData = 3;
    await expect(getInAppNotificationUnreadCount("lead-a")).resolves.toBe(3);
    expect(client.rpc).toHaveBeenCalledWith("count_unread_in_app_notifications", { target_profile_id: "lead-a" });
    await expect(getInAppNotificationPage("other-user")).rejects.toThrow("Notifications are unavailable.");
  });

  it("uses the verified Couple read context for paginated read-only View As history", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ effectiveIdentity: { id: "selected-couple", roles: ["couple"] }, isImpersonating: true });
    state.coupleContext.mockResolvedValue({ caseId: "case-1", client, isImpersonating: true, profileId: "selected-couple" });
    state.rpcData = [];
    await expect(getInAppNotificationPage("selected-couple", { limit: 5 })).resolves.toEqual({ items: [], nextCursor: null });
    await expect(getInAppNotificationUnreadCount("selected-couple")).resolves.toBe(0);
    expect(state.coupleContext).toHaveBeenCalledTimes(2);
    expect(client.rpc).toHaveBeenNthCalledWith(1, "list_in_app_notification_page", {
      target_profile_id: "selected-couple", target_before_created_at: undefined, target_before_id: undefined, target_limit: 5,
    });
    expect(client.rpc).toHaveBeenNthCalledWith(2, "count_unread_in_app_notifications", { target_profile_id: "selected-couple" });
  });

  it("returns an empty read-only View As feed when no authorized Couple case is available", async () => {
    state.identity.mockResolvedValue({ effectiveIdentity: { id: "selected-couple", roles: ["couple"] }, isImpersonating: true });
    state.coupleContext.mockResolvedValue(null);
    await expect(getInAppNotificationPage("selected-couple")).resolves.toEqual({ items: [], nextCursor: null });
    await expect(getInAppNotificationUnreadCount("selected-couple")).resolves.toBe(0);
    expect(state.serverClient).not.toHaveBeenCalled();
  });

  it("surfaces authorization failures instead of claiming there are no notifications", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ effectiveIdentity: { id: "admin-a" }, isImpersonating: false });
    state.serverClient.mockResolvedValue(client);
    state.rpcError = { code: "42501", message: "permission denied" };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(getInAppNotificationPage("admin-a")).rejects.toThrow("Notifications are unavailable due to an authorization failure.");
    errorSpy.mockRestore();
  });

});
