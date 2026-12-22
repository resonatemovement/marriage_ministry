import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireOneOfRoles: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(), assertWritesAllowed: vi.fn(), requestIdentity: vi.fn(), notificationPage: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfRoles: mocks.requireOneOfRoles }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ rpc: mocks.rpc })) }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: mocks.assertWritesAllowed }));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.requestIdentity }));
vi.mock("./in-app-queries", () => ({ getInAppNotificationPage: mocks.notificationPage }));

import { loadMyInAppNotificationPage, markAllInAppNotificationsRead, markInAppNotificationRead } from "./in-app-actions";

describe("markInAppNotificationRead server action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOneOfRoles.mockResolvedValue({ id: "partner-a", roles: ["couple"] });
    mocks.assertWritesAllowed.mockResolvedValue(undefined);
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.requestIdentity.mockResolvedValue({ effectiveIdentity: { id: "profile-a" }, isImpersonating: false });
    mocks.notificationPage.mockResolvedValue({ items: [], nextCursor: null });
  });

  it("delegates recipient ownership to the narrow database RPC", async () => {
    await expect(markInAppNotificationRead("notification-1")).resolves.toEqual({ success: true });
    expect(mocks.requireOneOfRoles).toHaveBeenCalledWith(["couple", "admin", "super_admin", "campus_lead"], "/dashboard");
    expect(mocks.rpc).toHaveBeenCalledWith("mark_in_app_notification_read", { target_notification_id: "notification-1" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workspace");
  });

  it("does not treat another recipient's notification as marked", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(markInAppNotificationRead("other-notification")).resolves.toEqual({ success: false });
  });

  it("denies notification mutation before authorization or persistence while impersonating", async () => {
    mocks.assertWritesAllowed.mockRejectedValue(new Error("Changes are disabled while viewing as another user."));
    await expect(markInAppNotificationRead("notification-1")).rejects.toThrow("Changes are disabled");
    expect(mocks.requireOneOfRoles).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("marks all eligible notifications through the owner-scoped RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: 4, error: null });
    await expect(markAllInAppNotificationsRead()).resolves.toEqual({ success: true, updated: 4 });
    expect(mocks.rpc).toHaveBeenCalledWith("mark_all_in_app_notifications_read");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workspace");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("blocks Mark All as Read in View As before calling the RPC", async () => {
    mocks.assertWritesAllowed.mockRejectedValue(new Error("Changes are disabled while viewing as another user."));
    await expect(markAllInAppNotificationsRead()).rejects.toThrow("Changes are disabled");
    expect(mocks.requireOneOfRoles).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("loads paginated history only for the authenticated effective recipient", async () => {
    const cursor = { createdAt: "2026-12-21T12:00:00Z", id: "notification-a" };
    mocks.notificationPage.mockResolvedValue({ items: [{ id: "notification-b" }], nextCursor: null });
    await expect(loadMyInAppNotificationPage(cursor, 10)).resolves.toEqual({ success: true, page: { items: [{ id: "notification-b" }], nextCursor: null } });
    expect(mocks.notificationPage).toHaveBeenCalledWith("profile-a", { cursor, limit: 10 });
  });

  it("keeps View As reads limited to the authorized Couple notification scope", async () => {
    mocks.requestIdentity.mockResolvedValue({ effectiveIdentity: { id: "selected-coach", roles: ["coach"] }, isImpersonating: true });
    await expect(loadMyInAppNotificationPage()).resolves.toEqual({ success: false, error: "Notification history could not be loaded. Try again." });
    expect(mocks.notificationPage).not.toHaveBeenCalled();

    mocks.requestIdentity.mockResolvedValue({ effectiveIdentity: { id: "selected-couple", roles: ["couple"] }, isImpersonating: true });
    mocks.notificationPage.mockResolvedValue({ items: [{ id: "homework-notification" }], nextCursor: null });
    await expect(loadMyInAppNotificationPage()).resolves.toMatchObject({ success: true, page: { items: [{ id: "homework-notification" }] } });
    expect(mocks.notificationPage).toHaveBeenCalledWith("selected-couple", { cursor: undefined, limit: 20 });
  });
});
