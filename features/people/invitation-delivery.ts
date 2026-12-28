import "server-only";

import { randomBytes } from "node:crypto";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnvironment } from "@/lib/supabase/env";
import { assertViewAsWritesAllowed } from "@/features/auth/view-as-context";
import { authEmailRecipientAllowed } from "@/features/auth/auth-email-routing";
import { deliveryCategory, type InvitationDeliveryFailure } from "./invitation-delivery-model";

export type { InvitationDeliveryFailure } from "./invitation-delivery-model";

type ActivationDeliveryResult =
  | { success: true; authUserId: string }
  | { success: false; category: InvitationDeliveryFailure; authUserId: string | null };

function requiredSecretKey() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Missing required Supabase server configuration");
  return key;
}

function activationRedirectUrl() {
  const appUrl = process.env.APP_URL;
  if (!appUrl) throw new Error("Missing application URL configuration");

  return new URL("/auth/activate", appUrl).toString();
}

function internalPassword() {
  // The value only exists long enough for the Admin API request and is never returned.
  return `${randomBytes(32).toString("base64url")}aA1!`;
}

export async function createAuthIdentityAndSendActivation(email: string): Promise<ActivationDeliveryResult> {
  await assertViewAsWritesAllowed();
  if (!authEmailRecipientAllowed(email)) return { success: false, category: "routing_blocked", authUserId: null };
  let redirectTo: string;
  try {
    redirectTo = activationRedirectUrl();
  } catch {
    return { success: false, category: "redirect_configuration", authUserId: null };
  }

  const { url, publishableKey } = getSupabaseEnvironment();
  const admin = createClient(url, requiredSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
  const created = await admin.auth.admin.createUser({
    email,
    password: internalPassword(),
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    return { success: false, category: deliveryCategory(created.error?.message ?? ""), authUserId: null };
  }

  const deliveryClient = createClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const delivery = await deliveryClient.auth.resetPasswordForEmail(email, { redirectTo });
  if (delivery.error) {
    return { success: false, category: deliveryCategory(delivery.error.message), authUserId: created.data.user.id };
  }

  return { success: true, authUserId: created.data.user.id };
}

export async function sendActivationForExistingAuthIdentity(email: string): Promise<{ success: true } | { success: false; category: InvitationDeliveryFailure }> {
  await assertViewAsWritesAllowed();
  if (!authEmailRecipientAllowed(email)) return { success: false, category: "routing_blocked" };
  let redirectTo: string;
  try {
    redirectTo = activationRedirectUrl();
  } catch {
    return { success: false, category: "redirect_configuration" };
  }
  const { url, publishableKey } = getSupabaseEnvironment();
  const delivery = await createClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } }).auth.resetPasswordForEmail(email, { redirectTo });
  return delivery.error ? { success: false, category: deliveryCategory(delivery.error.message) } : { success: true };
}

export async function deleteAuthIdentity(authUserId: string) {
  await assertViewAsWritesAllowed();
  const { url } = getSupabaseEnvironment();
  const admin = createClient(url, requiredSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
  return admin.auth.admin.deleteUser(authUserId);
}

export async function authIdentityMatchesInvitation(authUserId: string, email: string) {
  const { url } = getSupabaseEnvironment();
  const admin = createClient(url, requiredSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
  const result = await admin.auth.admin.getUserById(authUserId);
  return !result.error && result.data.user?.email?.toLowerCase() === email.toLowerCase();
}

/** Keep the pending identity ID; rotate its password and recovery token before the new address is published. */
export async function correctPendingInvitationAuthIdentity(authUserId: string, oldEmail: string, newEmail: string) {
  await assertViewAsWritesAllowed();
  if (!authEmailRecipientAllowed(newEmail)) return { success: false as const, changed: false, reason: "routing_blocked" as const };
  const { url } = getSupabaseEnvironment();
  const admin = createClient(url, requiredSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
  const current = await admin.auth.admin.getUserById(authUserId);
  if (current.error || current.data.user?.email?.toLowerCase() !== oldEmail) return { success: false as const, changed: false };
  const updated = await admin.auth.admin.updateUserById(authUserId, { email: newEmail, password: internalPassword(), email_confirm: true });
  if (updated.error || updated.data.user?.email?.toLowerCase() !== newEmail) {
    const verified = await admin.auth.admin.getUserById(authUserId);
    return { success: false as const, changed: Boolean(verified.error || verified.data.user?.email?.toLowerCase() !== oldEmail) };
  }
  // Generating a replacement recovery token invalidates the previously delivered link without sending mail.
  const rotated = await admin.auth.admin.generateLink({ type: "recovery", email: newEmail });
  if (rotated.error) return { success: false as const, changed: true };
  return { success: true as const, changed: true };
}
