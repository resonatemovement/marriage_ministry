import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  assertViewAsWritesAllowed: vi.fn(),
  createUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
  generateLink: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: () => ({ url: "https://lctkqjjkhpyootwvttvj.supabase.co", publishableKey: "public-test-key" }) }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: mocks.assertViewAsWritesAllowed }));

import { correctPendingInvitationAuthIdentity, createAuthIdentityAndSendActivation, sendActivationForExistingAuthIdentity } from "./invitation-delivery";

function configureVerifiedDev() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_J5QbuVHBVRyQeq78Qd6G9HmJFbVt");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "main");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://lctkqjjkhpyootwvttvj.supabase.co");
  vi.stubEnv("DEV_EMAIL_TEST_MODE", "true");
  vi.stubEnv("ONBOARDING_REMINDER_DEV_ALLOWED_RECIPIENTS", "reedrichards@mailinator.com,suestorm@mailinator.com");
  vi.stubEnv("APP_URL", "https://marriage-ministry-dev.vercel.app");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret-mock");
  mocks.assertViewAsWritesAllowed.mockResolvedValue(undefined);
  mocks.createUser.mockResolvedValue({ data: { user: { id: "auth-user" } }, error: null });
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  mocks.getUserById.mockResolvedValue({ data: { user: { email: "reedrichards@mailinator.com" } }, error: null });
  mocks.updateUserById.mockResolvedValue({ data: { user: { email: "suestorm@mailinator.com" } }, error: null });
  mocks.generateLink.mockResolvedValue({ data: {}, error: null });
  mocks.createClient.mockReturnValue({
    auth: {
      admin: { createUser: mocks.createUser, getUserById: mocks.getUserById, updateUserById: mocks.updateUserById, generateLink: mocks.generateLink },
      resetPasswordForEmail: mocks.resetPasswordForEmail,
    },
  });
}

describe("Auth invitation email routing", () => {
  beforeEach(() => { vi.clearAllMocks(); configureVerifiedDev(); });
  afterEach(() => vi.unstubAllEnvs());

  it("blocks a non-allowlisted initial invite before creating an Auth identity", async () => {
    await expect(createAuthIdentityAndSendActivation("outside@example.com")).resolves.toEqual({ success: false, category: "routing_blocked", authUserId: null });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("creates and sends through Supabase Auth for an explicitly allowlisted invitation", async () => {
    await expect(createAuthIdentityAndSendActivation("reedrichards@mailinator.com")).resolves.toEqual({ success: true, authUserId: "auth-user" });
    expect(mocks.createUser).toHaveBeenCalledOnce();
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("reedrichards@mailinator.com", { redirectTo: "https://marriage-ministry-dev.vercel.app/auth/activate" });
  });

  it("blocks an unapproved invitation resend before calling Supabase Auth", async () => {
    await expect(sendActivationForExistingAuthIdentity("outside@example.com")).resolves.toEqual({ success: false, category: "routing_blocked" });
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("blocks mismatched environment identity and a corrected pending address before Auth mutation", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://wrong.supabase.co");
    await expect(sendActivationForExistingAuthIdentity("reedrichards@mailinator.com")).resolves.toEqual({ success: false, category: "routing_blocked" });
    await expect(correctPendingInvitationAuthIdentity("auth-user", "reedrichards@mailinator.com", "suestorm@mailinator.com")).resolves.toEqual({ success: false, changed: false, reason: "routing_blocked" });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("preserves Auth email correction and recovery-link rotation for an allowed pending address", async () => {
    await expect(correctPendingInvitationAuthIdentity("auth-user", "reedrichards@mailinator.com", "suestorm@mailinator.com"))
      .resolves.toEqual({ success: true, changed: true });
    expect(mocks.updateUserById).toHaveBeenCalledWith("auth-user", expect.objectContaining({ email: "suestorm@mailinator.com", email_confirm: true }));
    expect(mocks.generateLink).toHaveBeenCalledWith({ type: "recovery", email: "suestorm@mailinator.com" });
  });

  it("preserves the View As write guard before all Auth email work", async () => {
    mocks.assertViewAsWritesAllowed.mockRejectedValue(new Error("View As blocked"));
    await expect(sendActivationForExistingAuthIdentity("reedrichards@mailinator.com")).rejects.toThrow("View As blocked");
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
