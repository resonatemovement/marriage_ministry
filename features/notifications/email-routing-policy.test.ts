import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { deliverRoutedEmail, routeEmailRecipients, RESONATE_DEV_SUPABASE_PROJECT_REF, RESONATE_DEV_VERCEL_PROJECT_ID } from "./email-routing-policy";
import type { EmailMessage } from "./types";

const devUrl = `https://${RESONATE_DEV_SUPABASE_PROJECT_REF}.supabase.co`;
const devAllowlist = "one@mailinator.com,two@mailinator.com";
const localDev = { nodeEnv: "development", supabaseUrl: devUrl, devTestMode: "true", allowedRecipients: devAllowlist };
const deployedDev = {
  nodeEnv: "production",
  vercel: "1", vercelEnv: "production", vercelProjectId: RESONATE_DEV_VERCEL_PROJECT_ID,
  vercelGitCommitRef: "main", supabaseUrl: devUrl, devTestMode: "true", allowedRecipients: devAllowlist,
};
const preview = {
  nodeEnv: "production",
  vercel: "1", vercelEnv: "preview", vercelProjectId: RESONATE_DEV_VERCEL_PROJECT_ID,
  vercelGitCommitRef: "feature/email-routing", supabaseUrl: devUrl, previewTestMode: "true", allowedRecipients: devAllowlist,
};
const production = {
  nodeEnv: "production",
  vercel: "1", vercelEnv: "production", vercelProjectId: "production-project",
  supabaseUrl: "https://prodref.supabase.co", productionVercelProjectId: "production-project",
  productionSupabaseProjectRef: "prodref",
};
const message: EmailMessage = { to: "one@mailinator.com", subject: "test", text: "text", html: "<p>html</p>" };

describe("canonical Resend email routing policy", () => {
  it.each([
    ["local DEV", localDev, "local_dev"],
    ["deployed DEV", deployedDev, "deployed_dev"],
  ] as const)("allows an explicitly approved recipient in %s", (_label, environment, expectedEnvironment) => {
    expect(routeEmailRecipients("ONE@mailinator.com", environment)).toEqual({
      environment: expectedEnvironment,
      outcome: "allowlisted",
      intendedRecipients: ["one@mailinator.com"],
      routedRecipients: ["one@mailinator.com"],
      reason: null,
    });
  });

  it.each([
    { ...localDev, devTestMode: undefined },
    { ...localDev, supabaseUrl: "https://other-ref.supabase.co" },
    { ...deployedDev, vercelGitCommitRef: "feature/branch" },
    { ...deployedDev, nodeEnv: "development" },
    { ...deployedDev, vercelProjectId: "other-project" },
    { ...deployedDev, vercelEnv: "preview" },
    { ...deployedDev, supabaseUrl: "not-a-url" },
  ])("blocks missing, mismatched, or unknown DEV identity and safety configuration", (environment) => {
    expect(routeEmailRecipients("one@mailinator.com", environment)).toMatchObject({ outcome: "blocked", routedRecipients: [] });
  });

  it.each([["local DEV", localDev, "local_dev"], ["deployed DEV", deployedDev, "deployed_dev"]] as const)("blocks a non-allowlisted recipient in %s without rerouting it", (_label, environment, expectedEnvironment) => {
    expect(routeEmailRecipients("person@example.com", environment)).toEqual({
      environment: expectedEnvironment, outcome: "blocked", intendedRecipients: ["person@example.com"],
      routedRecipients: [], reason: "recipient_not_allowlisted_for_dev",
    });
  });

  it("deduplicates normalized recipients and rejects malformed recipient lists", () => {
    expect(routeEmailRecipients(["ONE@mailinator.com", "one@mailinator.com", "two@mailinator.com"], localDev)).toMatchObject({
      outcome: "allowlisted", intendedRecipients: ["one@mailinator.com", "two@mailinator.com"],
    });
    expect(routeEmailRecipients(["one@mailinator.com", "not-an-email"], localDev)).toMatchObject({ outcome: "blocked", routedRecipients: [] });
    expect(routeEmailRecipients([], localDev)).toMatchObject({ outcome: "blocked", routedRecipients: [] });
  });

  it("keeps Preview closed without explicit mode or exact approved recipient", () => {
    expect(routeEmailRecipients("one@mailinator.com", { ...preview, previewTestMode: undefined })).toMatchObject({ outcome: "blocked", reason: "preview_testing_not_authorized" });
    expect(routeEmailRecipients("outside@mailinator.com", preview)).toMatchObject({ outcome: "blocked", reason: "recipient_not_allowlisted_for_preview" });
    expect(routeEmailRecipients("one@mailinator.com", { ...preview, supabaseUrl: "https://other-ref.supabase.co" })).toMatchObject({ environment: "unknown", outcome: "blocked" });
  });

  it("permits intended-recipient delivery only for the exact configured Production identity", () => {
    expect(routeEmailRecipients("person@example.com", production)).toMatchObject({
      environment: "production", outcome: "production", intendedRecipients: ["person@example.com"], routedRecipients: ["person@example.com"],
    });
    expect(routeEmailRecipients("person@example.com", { ...production, productionSupabaseProjectRef: undefined })).toMatchObject({ environment: "unknown", outcome: "blocked" });
    expect(routeEmailRecipients("person@example.com", { ...production, productionVercelProjectId: "wrong-project" })).toMatchObject({ environment: "unknown", outcome: "blocked" });
    expect(routeEmailRecipients("person@example.com", { ...production, devTestMode: "true" })).toMatchObject({ environment: "production", outcome: "blocked", reason: "test_mode_misconfigured_for_production" });
  });

  it("passes routed recipients to a mocked provider and never calls it for a blocked route", async () => {
    const send = vi.fn(async () => ({ success: true as const, providerMessageId: "mock-resend-id" }));
    const provider = { send };
    await expect(deliverRoutedEmail(message, provider, localDev)).resolves.toMatchObject({
      decision: { outcome: "allowlisted", intendedRecipients: ["one@mailinator.com"], routedRecipients: ["one@mailinator.com"] },
      result: { success: true, providerMessageId: "mock-resend-id" },
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "one@mailinator.com" }));

    const blockedProvider = { send: vi.fn() };
    await expect(deliverRoutedEmail(message, blockedProvider, { ...preview, previewTestMode: undefined })).resolves.toMatchObject({
      decision: { outcome: "blocked", routedRecipients: [] },
      result: { success: false, errorCategory: "routing_blocked" },
    });
    expect(blockedProvider.send).not.toHaveBeenCalled();
  });

  it("does not call Resend for a non-allowlisted DEV recipient", async () => {
    const send = vi.fn();
    const result = await deliverRoutedEmail({ ...message, to: "person@example.com" }, { send }, localDev);
    expect(result.decision).toMatchObject({
      outcome: "blocked", intendedRecipients: ["person@example.com"], routedRecipients: [], reason: "recipient_not_allowlisted_for_dev",
    });
    expect(send).not.toHaveBeenCalled();
  });
});
