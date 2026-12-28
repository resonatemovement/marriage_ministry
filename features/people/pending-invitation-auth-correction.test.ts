import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), updateUser: vi.fn(), generateLink: vi.fn(), viewAs: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: mocks.viewAs }));
vi.mock("@/features/auth/auth-email-routing", () => ({ authEmailRecipientAllowed: () => true }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: () => ({ url: "https://example.supabase.co", publishableKey: "test" }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { admin: { getUserById: mocks.getUser, updateUserById: mocks.updateUser, generateLink: mocks.generateLink } } }) }));

import { correctPendingInvitationAuthIdentity } from "./invitation-delivery";

describe("pending invitation Auth correction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_SECRET_KEY = "test-secret";
    mocks.getUser.mockResolvedValue({ data: { user: { email: "old@example.test" } }, error: null });
    mocks.updateUser.mockResolvedValue({ data: { user: { email: "new@example.test" } }, error: null });
    mocks.generateLink.mockResolvedValue({ data: { properties: {} }, error: null });
  });

  it("retains the Auth user ID, rotates the password and old recovery link, and never sends email", async () => {
    expect(await correctPendingInvitationAuthIdentity("auth-1", "old@example.test", "new@example.test")).toEqual({ success: true, changed: true });
    expect(mocks.getUser).toHaveBeenCalledWith("auth-1");
    expect(mocks.updateUser).toHaveBeenCalledWith("auth-1", expect.objectContaining({ email: "new@example.test", email_confirm: true, password: expect.any(String) }));
    expect(mocks.generateLink).toHaveBeenCalledWith({ type: "recovery", email: "new@example.test" });
  });

  it("refuses a mismatched identity before changing Auth", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: "another@example.test" } }, error: null });
    expect(await correctPendingInvitationAuthIdentity("auth-1", "old@example.test", "new@example.test")).toEqual({ success: false, changed: false });
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it("reports a changed identity requiring recovery if token rotation fails", async () => {
    mocks.generateLink.mockResolvedValue({ data: null, error: { message: "Unavailable" } });
    expect(await correctPendingInvitationAuthIdentity("auth-1", "old@example.test", "new@example.test")).toEqual({ success: false, changed: true });
  });
});
