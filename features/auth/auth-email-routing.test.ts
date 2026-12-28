import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { authEmailRecipientAllowed } from "./auth-email-routing";
import { RESONATE_DEV_SUPABASE_PROJECT_REF, RESONATE_DEV_VERCEL_PROJECT_ID, type EmailEnvironmentIdentity } from "@/features/notifications/email-routing-policy";

const devIdentity: EmailEnvironmentIdentity = {
  nodeEnv: "production",
  vercel: "1",
  vercelEnv: "production",
  vercelProjectId: RESONATE_DEV_VERCEL_PROJECT_ID,
  vercelGitCommitRef: "main",
  supabaseUrl: `https://${RESONATE_DEV_SUPABASE_PROJECT_REF}.supabase.co`,
  devTestMode: "true",
  allowedRecipients: "reedrichards@mailinator.com,suestorm@mailinator.com",
};

describe("Supabase Auth email initiation policy", () => {
  it("allows only explicitly listed Mailinator recipients in local DEV", () => {
    const local: EmailEnvironmentIdentity = {
      nodeEnv: "development", supabaseUrl: `https://${RESONATE_DEV_SUPABASE_PROJECT_REF}.supabase.co`,
      devTestMode: "true", allowedRecipients: "reedrichards@mailinator.com,suestorm@mailinator.com",
    };
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", local)).toBe(true);
    expect(authEmailRecipientAllowed("other@mailinator.com", local)).toBe(false);
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...local, vercel: "1" })).toBe(false);
  });

  it("allows only explicit Mailinator recipients in verified DEV", () => {
    expect(authEmailRecipientAllowed("ReedRichards@mailinator.com", devIdentity)).toBe(true);
    expect(authEmailRecipientAllowed("suestorm@mailinator.com", devIdentity)).toBe(true);
    expect(authEmailRecipientAllowed("other@mailinator.com", devIdentity)).toBe(false);
    expect(authEmailRecipientAllowed("reedrichards@example.com", devIdentity)).toBe(false);
  });

  it("blocks allowlisted recipients when DEV identity or test mode is mismatched", () => {
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...devIdentity, supabaseUrl: "https://wrong.supabase.co" })).toBe(false);
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...devIdentity, vercelGitCommitRef: "feature/other" })).toBe(false);
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...devIdentity, devTestMode: undefined })).toBe(false);
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...devIdentity, allowedRecipients: undefined })).toBe(false);
  });

  it("requires explicit authorized Preview mode and recipients", () => {
    const preview: EmailEnvironmentIdentity = {
      nodeEnv: "production", vercel: "1", vercelEnv: "preview", vercelProjectId: RESONATE_DEV_VERCEL_PROJECT_ID,
      vercelGitCommitRef: "fix/application-testing", supabaseUrl: `https://${RESONATE_DEV_SUPABASE_PROJECT_REF}.supabase.co`,
      previewTestMode: "true", allowedRecipients: "reedrichards@mailinator.com,suestorm@mailinator.com",
    };
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", preview)).toBe(true);
    expect(authEmailRecipientAllowed("reedrichards@mailinator.com", { ...preview, previewTestMode: undefined })).toBe(false);
    expect(authEmailRecipientAllowed("other@mailinator.com", preview)).toBe(false);
    expect(authEmailRecipientAllowed("person@example.com", { ...preview, supabaseUrl: "https://wrong.supabase.co" })).toBe(false);
  });

  it("allows intended recipients only for the exact Production identity", () => {
    const production: EmailEnvironmentIdentity = {
      nodeEnv: "production", vercel: "1", vercelEnv: "production", vercelProjectId: "production-project",
      supabaseUrl: "https://productionref.supabase.co", productionVercelProjectId: "production-project",
      productionSupabaseProjectRef: "productionref",
    };
    expect(authEmailRecipientAllowed("person@example.com", production)).toBe(true);
    expect(authEmailRecipientAllowed("person@example.com", { ...production, productionVercelProjectId: undefined })).toBe(false);
    expect(authEmailRecipientAllowed("person@example.com", { ...production, productionSupabaseProjectRef: "other-ref" })).toBe(false);
  });
});
