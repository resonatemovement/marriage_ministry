import "server-only";

import { parseEmailTestRecipientAllowlist } from "./email-recipient-allowlist.ts";
import type { EmailMessage, EmailProvider, ProviderSendResult } from "./types";

export const RESONATE_DEV_SUPABASE_PROJECT_REF = "lctkqjjkhpyootwvttvj";
export const RESONATE_DEV_VERCEL_PROJECT_ID = "prj_J5QbuVHBVRyQeq78Qd6G9HmJFbVt";

export type EmailEnvironmentIdentity = {
  nodeEnv?: string;
  vercel?: string;
  vercelEnv?: string;
  vercelProjectId?: string;
  vercelGitCommitRef?: string;
  supabaseUrl?: string;
  devTestMode?: string;
  previewTestMode?: string;
  allowedRecipients?: string;
  productionVercelProjectId?: string;
  productionSupabaseProjectRef?: string;
};

export type EmailRoutingEnvironment = "local_dev" | "deployed_dev" | "preview" | "production" | "unknown";
export type EmailRoutingOutcome = "allowlisted" | "production" | "blocked";

export type EmailRoutingDecision = {
  environment: EmailRoutingEnvironment;
  outcome: EmailRoutingOutcome;
  intendedRecipients: string[];
  routedRecipients: string[];
  reason: string | null;
};

function supabaseProjectRef(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) return null;
    const match = /^([a-z0-9]+)\.supabase\.co$/i.exec(url.hostname);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function classifyEmailEnvironment(environment: EmailEnvironmentIdentity): EmailRoutingEnvironment {
  const projectRef = supabaseProjectRef(environment.supabaseUrl);
  if (!projectRef) return "unknown";

  const localIdentity = environment.vercel === undefined
    && environment.vercelEnv === undefined
    && environment.vercelProjectId === undefined
    && environment.vercelGitCommitRef === undefined;
  if (localIdentity && environment.nodeEnv === "development" && projectRef === RESONATE_DEV_SUPABASE_PROJECT_REF) return "local_dev";

  if (environment.vercel !== "1" || environment.nodeEnv !== "production" || !environment.vercelProjectId) return "unknown";
  if (environment.vercelEnv === "preview") {
    return environment.vercelProjectId === RESONATE_DEV_VERCEL_PROJECT_ID && projectRef === RESONATE_DEV_SUPABASE_PROJECT_REF
      ? "preview"
      : "unknown";
  }
  if (environment.vercelEnv !== "production") return "unknown";

  if (environment.vercelProjectId === RESONATE_DEV_VERCEL_PROJECT_ID) {
    return projectRef === RESONATE_DEV_SUPABASE_PROJECT_REF && environment.vercelGitCommitRef === "main"
      ? "deployed_dev"
      : "unknown";
  }

  return environment.productionVercelProjectId === environment.vercelProjectId
    && environment.productionSupabaseProjectRef === projectRef
    && projectRef !== RESONATE_DEV_SUPABASE_PROJECT_REF
    ? "production"
    : "unknown";
}

function normalizedRecipients(value: EmailMessage["to"]): string[] | null {
  const recipients = (Array.isArray(value) ? value : [value]).map((recipient) => recipient.trim().toLowerCase());
  if (!recipients.length || recipients.some((recipient) => recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))) return null;
  return [...new Set(recipients)];
}

function blocked(environment: EmailRoutingEnvironment, intendedRecipients: string[], reason: string): EmailRoutingDecision {
  return { environment, outcome: "blocked", intendedRecipients, routedRecipients: [], reason };
}

export function routeEmailRecipients(
  recipients: EmailMessage["to"],
  identity: EmailEnvironmentIdentity,
): EmailRoutingDecision {
  const intendedRecipients = normalizedRecipients(recipients);
  const environment = classifyEmailEnvironment(identity);
  if (!intendedRecipients) return blocked(environment, [], "invalid_recipients");
  if (environment === "unknown") return blocked(environment, intendedRecipients, "environment_identity_unverified");

  if (environment === "production") {
    if (identity.devTestMode === "true" || identity.previewTestMode === "true") return blocked(environment, intendedRecipients, "test_mode_misconfigured_for_production");
    return { environment, outcome: "production", intendedRecipients, routedRecipients: intendedRecipients, reason: null };
  }

  const approvedRecipients = parseEmailTestRecipientAllowlist(identity.allowedRecipients);
  if (environment === "preview") {
    if (identity.previewTestMode !== "true") return blocked(environment, intendedRecipients, "preview_testing_not_authorized");
    if (!approvedRecipients.length || intendedRecipients.some((recipient) => !approvedRecipients.includes(recipient))) {
      return blocked(environment, intendedRecipients, "recipient_not_allowlisted_for_preview");
    }
    return { environment, outcome: "allowlisted", intendedRecipients, routedRecipients: intendedRecipients, reason: null };
  }

  if (identity.devTestMode !== "true") return blocked(environment, intendedRecipients, "dev_email_test_mode_not_enabled");
  if (approvedRecipients.length && intendedRecipients.every((recipient) => approvedRecipients.includes(recipient))) {
    return { environment, outcome: "allowlisted", intendedRecipients, routedRecipients: intendedRecipients, reason: null };
  }
  return blocked(environment, intendedRecipients, "recipient_not_allowlisted_for_dev");
}

export function currentEmailEnvironmentIdentity(): EmailEnvironmentIdentity {
  return {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV,
    vercelProjectId: process.env.VERCEL_PROJECT_ID,
    vercelGitCommitRef: process.env.VERCEL_GIT_COMMIT_REF,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    devTestMode: process.env.DEV_EMAIL_TEST_MODE,
    previewTestMode: process.env.PREVIEW_EMAIL_TEST_MODE,
    allowedRecipients: process.env.ONBOARDING_REMINDER_DEV_ALLOWED_RECIPIENTS,
    productionVercelProjectId: process.env.EMAIL_PRODUCTION_VERCEL_PROJECT_ID,
    productionSupabaseProjectRef: process.env.EMAIL_PRODUCTION_SUPABASE_PROJECT_REF,
  };
}

export async function deliverRoutedEmail(
  message: EmailMessage,
  provider: EmailProvider,
  identity: EmailEnvironmentIdentity = currentEmailEnvironmentIdentity(),
): Promise<{ decision: EmailRoutingDecision; result: ProviderSendResult | null }> {
  const decision = routeEmailRecipients(message.to, identity);
  if (decision.outcome === "blocked") {
    return {
      decision,
      result: { success: false, errorCategory: "routing_blocked", errorMessage: "Email delivery is blocked by the environment routing policy.", deliveryCertainty: "rejected" },
    };
  }
  const routedTo = Array.isArray(message.to) ? decision.routedRecipients : decision.routedRecipients[0]!;
  const result = await provider.send({ ...message, to: routedTo });
  return { decision, result };
}
