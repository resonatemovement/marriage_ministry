import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), viewAsWriteBlockMessage: vi.fn(), resetPasswordForEmail: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: () => ({ url: "https://lctkqjjkhpyootwvttvj.supabase.co", publishableKey: "public-test-key" }) }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));

import { sendPasswordReset } from "./password-reset-actions";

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
}

describe("Auth password-reset action routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureVerifiedDev();
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    mocks.createClient.mockReturnValue({ auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("uses Supabase Auth only for explicitly allowlisted DEV recipients", async () => {
    await expect(sendPasswordReset(" REEDRICHARDS@mailinator.com ")).resolves.toEqual({ status: "confirmation" });
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("reedrichards@mailinator.com", { redirectTo: "https://marriage-ministry-dev.vercel.app/auth/password-reset" });
  });

  it("preserves account-enumeration-safe confirmation while blocking an unapproved address", async () => {
    await expect(sendPasswordReset("person@example.com")).resolves.toEqual({ status: "confirmation" });
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("blocks an approved address when the environment identity does not match DEV", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://wrong.supabase.co");
    await expect(sendPasswordReset("reedrichards@mailinator.com")).resolves.toEqual({ status: "confirmation" });
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("does not invoke Auth during View As", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("View As is read only.");
    await expect(sendPasswordReset("reedrichards@mailinator.com")).resolves.toEqual({ status: "confirmation" });
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
