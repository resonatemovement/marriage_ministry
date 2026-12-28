"use server";

import { revalidatePath } from "next/cache";

import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";

import { correctPendingInvitationAuthIdentity, createAuthIdentityAndSendActivation, sendActivationForExistingAuthIdentity } from "./invitation-delivery";
import { isInvitationEmail } from "./invitation-validation";
import { isValidPhone, normalizePhone } from "@/features/onboarding/phone";

type EditClaim = { claim_id: string; auth_user_id: string | null; old_email: string; new_email: string; email_changed: boolean };
type EditResult = { invitation_id: string; email_changed: boolean; email: string; name: string };
type RpcResult<T> = { data: T | null; error: { message: string; code?: string } | null };
type EditClient = {
  rpc(name: "begin_pending_invitation_edit", args: { target_invitation_id: string; expected_first_name: string; expected_last_name: string; expected_email: string; expected_phone: string; expected_gender: string; next_first_name: string; next_last_name: string; next_email: string; next_phone: string; next_gender: string }): Promise<RpcResult<EditClaim>>;
  rpc(name: "finish_pending_invitation_edit", args: { target_claim_id: string }): Promise<RpcResult<EditResult>>;
  rpc(name: "cancel_pending_invitation_edit", args: { target_claim_id: string }): Promise<RpcResult<void>>;
  rpc(name: string, args: Record<string, unknown>): Promise<RpcResult<unknown>>;
};

function editError(message: string) {
  if (message.includes("pending_invitation_edit_claims")) return "This invitation is already being updated. Refresh and try again.";
  if (message.includes("already belongs") || message.includes("duplicate key")) return "An active account or pending invitation already exists for this email.";
  if (message.includes("changed; reload")) return "Invitation details changed. Refresh and try again.";
  if (message.includes("unchanged")) return "No changes to save.";
  if (message.includes("requires recovery")) return "This invitation identity requires account recovery assistance.";
  return "This pending invitation could not be updated. Refresh and try again.";
}

export async function editPendingInvitation(formData: FormData): Promise<{ success: true; emailChanged: boolean; delivery: "sent" | "failed" | "unchanged" } | { error: string }> {
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], "/people");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  const invitationId = String(formData.get("invitationId") ?? "");
  const expectedFirstName = String(formData.get("expectedFirstName") ?? "");
  const expectedLastName = String(formData.get("expectedLastName") ?? "");
  const expectedEmail = String(formData.get("expectedEmail") ?? "");
  const expectedPhone = String(formData.get("expectedPhone") ?? "");
  const expectedGender = String(formData.get("expectedGender") ?? "");
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const rawPhone = String(formData.get("phone") ?? "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  const gender = String(formData.get("gender") ?? "");
  if (!invitationId || !firstName || !lastName || firstName.length > 80 || lastName.length > 80 || email.length > 254 || !isInvitationEmail(email)
    || (rawPhone && (!phone || !isValidPhone(phone))) || (gender && gender !== "male" && gender !== "female")) return { error: "Enter valid name, email, phone, and gender details." };
  const client = (await createServerSupabaseClient()) as unknown as EditClient;
  const begin = await client.rpc("begin_pending_invitation_edit", {
    target_invitation_id: invitationId, expected_first_name: expectedFirstName, expected_last_name: expectedLastName,
    expected_email: expectedEmail, expected_phone: expectedPhone, expected_gender: expectedGender,
    next_first_name: firstName, next_last_name: lastName, next_email: email, next_phone: phone, next_gender: gender,
  });
  if (begin.error || !begin.data) return { error: editError(begin.error?.message ?? "") };
  const claim = begin.data;
  if (claim.email_changed && claim.auth_user_id) {
    let auth: Awaited<ReturnType<typeof correctPendingInvitationAuthIdentity>>;
    try { auth = await correctPendingInvitationAuthIdentity(claim.auth_user_id, claim.old_email, claim.new_email); }
    catch { return { error: "Auth correction could not be confirmed. This invitation is locked for recovery assistance." }; }
    if (!auth.success) {
      if (!auth.changed) {
        const canceled = await client.rpc("cancel_pending_invitation_edit", { target_claim_id: claim.claim_id });
        if (canceled.error) return { error: "Auth correction could not be confirmed. This invitation is locked for recovery assistance." };
      }
      if ("reason" in auth && auth.reason === "routing_blocked") return { error: "Email delivery is blocked by the current environment recipient policy. No invitation details changed." };
      return { error: auth.changed ? "The Auth address changed, but link rotation failed. This invitation is locked for recovery assistance." : "The Auth identity could not be updated. No invitation details changed." };
    }
  }
  const finished = await client.rpc("finish_pending_invitation_edit", { target_claim_id: claim.claim_id });
  if (finished.error || !finished.data) {
    if (!claim.email_changed || !claim.auth_user_id) {
      const canceled = await client.rpc("cancel_pending_invitation_edit", { target_claim_id: claim.claim_id });
      if (canceled.error) return { error: "Invitation synchronization could not be confirmed. This invitation is locked for recovery assistance." };
    }
    return { error: claim.email_changed && claim.auth_user_id ? "The Auth identity changed, but invitation synchronization failed. This invitation is locked for recovery assistance." : editError(finished.error?.message ?? "") };
  }
  revalidatePath("/people");
  if (!claim.email_changed) return { success: true, emailChanged: false, delivery: "unchanged" };

  const campusLeadOnly = identity.roles.includes("campus_lead") && !identity.roles.includes("admin") && !identity.roles.includes("super_admin");
  const delivery = await (async () => {
    try {
      return claim.auth_user_id
        ? await sendActivationForExistingAuthIdentity(email).then((result) => ({ ...result, authUserId: claim.auth_user_id }))
        : await createAuthIdentityAndSendActivation(email);
    } catch { return { success: false as const, category: "provider_unavailable" as const, authUserId: claim.auth_user_id }; }
  })();
  const authUserId = delivery.authUserId;
  const prefix = campusLeadOnly ? "record_campus_lead_invitation_" : "record_invitation_";
  if (authUserId && !claim.auth_user_id) {
    const recordedIdentity = await client.rpc(`${prefix}auth_identity`, { target_invitation_id: invitationId, target_auth_user_id: authUserId });
    if (recordedIdentity.error) return { error: "The address was updated, but account setup could not be recorded. Recovery assistance is required." };
  }
  const recordedDelivery = await client.rpc(`${prefix}delivery`, {
    target_invitation_id: invitationId, target_auth_user_id: authUserId, succeeded: delivery.success,
    failure_category: delivery.success ? null : delivery.category,
  });
  if (recordedDelivery.error) return { error: "The address was updated, but delivery history could not be recorded. Recovery assistance is required." };
  if (delivery.success) await client.rpc(`${prefix}resend`, { target_invitation_id: invitationId });
  return { success: true, emailChanged: true, delivery: delivery.success ? "sent" : "failed" };
}
