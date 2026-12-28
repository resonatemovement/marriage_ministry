import "server-only";

import { classifyEmailEnvironment, deliverRoutedEmail, routeEmailRecipients, type EmailEnvironmentIdentity } from "./email-routing-policy";
import { parseEmailTestRecipientAllowlist } from "./email-recipient-allowlist";
import type { EmailMessage, EmailProvider, ProviderSendResult } from "./types";

export type OnboardingReminderSafetyEnvironment = {
  safetyMode: string | undefined;
  vercel: string | undefined;
  vercelEnv: string | undefined;
  vercelProjectId: string | undefined;
  vercelGitCommitRef: string | undefined;
  supabaseUrl: string | undefined;
  allowedRecipients: string | undefined;
};

export type OnboardingReminderRecipientDecision =
  | { allowed: true }
  | { allowed: false; reason: "safety_disabled" | "environment_unverified" | "recipients_unconfigured" | "recipient_not_allowed" };

function emailIdentity(environment: OnboardingReminderSafetyEnvironment): EmailEnvironmentIdentity {
  return {
    nodeEnv: environment.vercel ? "production" : process.env.NODE_ENV,
    vercel: environment.vercel,
    vercelEnv: environment.vercelEnv,
    vercelProjectId: environment.vercelProjectId,
    vercelGitCommitRef: environment.vercelGitCommitRef,
    supabaseUrl: environment.supabaseUrl,
    devTestMode: environment.safetyMode,
    allowedRecipients: environment.allowedRecipients,
  };
}

function isVerifiedDevRuntime(environment: OnboardingReminderSafetyEnvironment) {
  return classifyEmailEnvironment(emailIdentity(environment)) === "deployed_dev";
}

export function parseOnboardingReminderAllowedRecipients(value: string | undefined) {
  return parseEmailTestRecipientAllowlist(value);
}

export function validateOnboardingReminderRecipient(
  recipientEmail: string,
  environment: OnboardingReminderSafetyEnvironment = onboardingReminderSafetyEnvironment(),
): OnboardingReminderRecipientDecision {
  if (environment.safetyMode !== "true") return { allowed: false, reason: "safety_disabled" };
  if (!isVerifiedDevRuntime(environment)) return { allowed: false, reason: "environment_unverified" };
  if (!parseEmailTestRecipientAllowlist(environment.allowedRecipients).length) return { allowed: false, reason: "recipients_unconfigured" };
  return routeEmailRecipients(recipientEmail, emailIdentity(environment)).outcome === "allowlisted"
    ? { allowed: true }
    : { allowed: false, reason: "recipient_not_allowed" };
}

function onboardingReminderSafetyEnvironment(): OnboardingReminderSafetyEnvironment {
  return {
    safetyMode: process.env.ONBOARDING_REMINDER_DEV_SAFETY_MODE,
    vercel: process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV,
    vercelProjectId: process.env.VERCEL_PROJECT_ID,
    vercelGitCommitRef: process.env.VERCEL_GIT_COMMIT_REF,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    allowedRecipients: process.env.ONBOARDING_REMINDER_DEV_ALLOWED_RECIPIENTS,
  };
}

export function getConfiguredOnboardingReminderRecipients(
  environment: OnboardingReminderSafetyEnvironment = onboardingReminderSafetyEnvironment(),
) {
  if (!isVerifiedDevRuntime(environment) || environment.safetyMode !== "true") return null;
  const recipients = parseEmailTestRecipientAllowlist(environment.allowedRecipients);
  return recipients.length ? recipients : null;
}

export function createOnboardingReminderEmailProvider(
  provider: EmailProvider,
  environment: OnboardingReminderSafetyEnvironment = onboardingReminderSafetyEnvironment(),
): EmailProvider {
  return {
    async send(message: EmailMessage): Promise<ProviderSendResult> {
      const routed = await deliverRoutedEmail(message, provider, emailIdentity(environment));
      return routed.result ?? { success: false, errorCategory: "configuration", errorMessage: "Onboarding reminder routing is unavailable." };
    },
  };
}
