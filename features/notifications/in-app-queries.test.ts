import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  identity: vi.fn(),
  serverClient: vi.fn(),
  coupleContext: vi.fn(),
  error: null as { code: string; message: string } | null,
  rows: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: state.serverClient }));
vi.mock("@/features/couple-workspace/read-context", () => ({ getCoupleReadContext: state.coupleContext }));

import { getInAppNotifications } from "./in-app-queries";

function makeClient() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(async () => ({ data: state.rows, error: state.error })),
  };
  return { from: vi.fn(() => query), query };
}

describe("impersonated Couple notification reads", () => {
  beforeEach(() => {
    state.identity.mockReset();
    state.serverClient.mockReset();
    state.coupleContext.mockReset();
    state.error = null;
    state.rows = [{ id: "notification-1", recipient_profile_id: "selected-couple" }];
  });

  it("uses the verified Couple read context client and selected recipient scope", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ isImpersonating: true });
    state.coupleContext.mockResolvedValue({ caseId: "case-1", client, isImpersonating: true, profileId: "selected-couple" });

    await expect(getInAppNotifications("selected-couple")).resolves.toEqual(state.rows);
    expect(state.coupleContext).toHaveBeenCalledWith("selected-couple");
    expect(client.from).toHaveBeenCalledWith("in_app_notifications");
    expect(client.query.eq).toHaveBeenCalledWith("recipient_profile_id", "selected-couple");
    expect(state.serverClient).not.toHaveBeenCalled();
  });

  it("surfaces authorization failures instead of claiming the recipient has no notifications", async () => {
    const client = makeClient();
    state.identity.mockResolvedValue({ isImpersonating: true });
    state.coupleContext.mockResolvedValue({ caseId: "case-1", client, isImpersonating: true, profileId: "selected-couple" });
    state.error = { code: "42501", message: "permission denied for table in_app_notifications" };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getInAppNotifications("selected-couple")).rejects.toThrow("Notifications are unavailable due to an authorization failure.");
    expect(errorSpy).toHaveBeenCalledWith("In-app notifications could not be loaded.", "code=42501", "message=permission denied for table in_app_notifications");
    errorSpy.mockRestore();
  });

});
