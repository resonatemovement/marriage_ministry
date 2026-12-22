"use server";

import { revalidatePath } from "next/cache";

import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";

import { createAuthIdentityAndSendActivation } from "@/features/people/invitation-delivery";
import { recordInvitationDelivery } from "@/features/people/invitation-actions";

import { isIntakeCloseReason, isIntakeRequestAction, normalizeIntakeReferralReason } from "./action-model";

type ActionResult = { success: true; delivery?: "complete" | "partial" } | { error: string };
type IntakeActionClient = {
  rpc(name: "take_intake_request_action", args: { target_request_id: string; target_action: string; target_reason_code: string | null; target_reason_detail: string | null }): Promise<{ error: { message: string } | null }>;
  rpc(name: "invite_intake_request", args: { target_request_id: string }): Promise<{ data: { invitation_ids: string[]; group_id: string | null; created: boolean } | null; error: { message: string } | null }>;
  rpc(name: "get_campus_lead_pending_group_invitations", args: { target_group_id: string }): Promise<{ data: { invitation_id: string; email: string }[] | null; error: { message: string } | null }>;
  rpc(name: "record_invitation_auth_identity", args: { target_invitation_id: string; target_auth_user_id: string }): Promise<{ error: { message: string } | null }>;
  rpc(name: "record_invitation_delivery", args: { target_invitation_id: string; target_auth_user_id: string | null; succeeded: boolean; failure_category: string | null }): Promise<{ error: { message: string } | null }>;
  rpc(name: "correct_intake_request_review_status", args: { target_request_id: string; target_status: "ready_for_review" | "under_review" }): Promise<{ error: { message: string } | null }>;
  from(name: "invitations"): { select(columns: string): { in(column: string, values: string[]): Promise<{ data: { id: string; email: string }[] | null; error: { message: string } | null }> } };
};

function revalidate(requestId: string) {
  revalidatePath("/intake-requests");
  revalidatePath("/intake-requests/" + requestId);
  revalidatePath("/people");
}

export async function takeIntakeRequestAction(formData: FormData): Promise<ActionResult> {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  const requestId = String(formData.get("requestId") ?? "");
  const action = String(formData.get("action") ?? "");
  const reasonCode = String(formData.get("reasonCode") ?? "");
  const reasonDetail = String(formData.get("reasonDetail") ?? "").trim();
  if (!requestId || !isIntakeRequestAction(action)) return { error: "Choose a valid request action." };
  if (action === "send_invite") return { error: "Only Admin or Super Admin may invite an Intake Request." };
  if (action === "close" && (!isIntakeCloseReason(reasonCode) || (reasonCode === "other" && !reasonDetail))) return { error: "Choose a close reason. Add a short explanation for Other." };
  const referralReason = action === "refer_elsewhere" ? normalizeIntakeReferralReason(reasonDetail) : null;
  if (action === "refer_elsewhere" && !referralReason) return { error: "Enter a referral reason between 10 and 500 characters." };

  const client = (await createServerSupabaseClient()) as unknown as IntakeActionClient;
  const { error } = await client.rpc("take_intake_request_action", {
    target_request_id: requestId,
    target_action: action,
    target_reason_code: action === "close" ? reasonCode : null,
    target_reason_detail: action === "close" && reasonCode === "other" ? reasonDetail : referralReason,
  });
  if (error) return { error: error.message.includes("valid close reason") ? "Choose a valid close reason." : error.message.includes("Referral reason") ? "Enter a referral reason between 10 and 500 characters." : "Unable to update this request. Please try again." };
  revalidate(requestId);
  return { success: true };
}

export async function correctIntakeRequestReviewStatus(requestId: string, nextStatus: "ready_for_review" | "under_review"): Promise<ActionResult> {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  if (!requestId || !["ready_for_review", "under_review"].includes(nextStatus)) return { error: "Choose a valid review status." };

  const client = (await createServerSupabaseClient()) as unknown as IntakeActionClient;
  const { error } = await client.rpc("correct_intake_request_review_status", {
    target_request_id: requestId,
    target_status: nextStatus,
  });
  if (error) return { error: "Unable to correct this request status. It may have changed or may no longer be eligible." };
  revalidate(requestId);
  return { success: true };
}

export async function sendIntakeRequestInvite(requestId: string): Promise<ActionResult> {
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  if (!requestId) return { error: "This request is no longer available." };
  const client = (await createServerSupabaseClient()) as unknown as IntakeActionClient;
  const { data, error } = await client.rpc("invite_intake_request", { target_request_id: requestId });
  if (error || !data) return { error: "Unable to create this Couple invitation. Review the request and try again." };
  if (!data.created) {
    revalidate(requestId);
    return { success: true };
  }
  const campusLeadOnly = identity.roles.includes("campus_lead") && !identity.roles.includes("admin") && !identity.roles.includes("super_admin");
  let invitations: { id: string; email: string }[] | null;
  let invitationsError: { message: string } | null;
  if (campusLeadOnly) {
    const projection = data.group_id
      ? await client.rpc("get_campus_lead_pending_group_invitations", { target_group_id: data.group_id })
      : { data: null, error: { message: "Created invitation group is unavailable" } };
    invitations = projection.data?.map(({ invitation_id, email }) => ({ id: invitation_id, email })) ?? null;
    invitationsError = projection.error;
  } else {
    const result = await client.from("invitations").select("id,email").in("id", data.invitation_ids);
    invitations = result.data;
    invitationsError = result.error;
  }
  if (invitationsError || !invitations || invitations.length !== 2 || !data.invitation_ids.every((id) => invitations.some((invitation) => invitation.id === id))) {
    revalidate(requestId);
    return { success: true, delivery: "partial" };
  }
  const outcomes = await Promise.all(invitations.map(async (invitation) => {
    let delivery: Awaited<ReturnType<typeof createAuthIdentityAndSendActivation>>;
    try {
      delivery = await createAuthIdentityAndSendActivation(invitation.email);
    } catch {
      try {
        await recordInvitationDelivery(client as never, invitation.id, { success: false, authUserId: null, category: "provider_unavailable" }, campusLeadOnly ? "campus_lead" : "admin");
      } catch {
        // The persisted invitation remains available for a later delivery retry.
      }
      return false;
    }
    try {
      return (await recordInvitationDelivery(client as never, invitation.id, delivery, campusLeadOnly ? "campus_lead" : "admin")) && delivery.success;
    } catch {
      return false;
    }
  }));
  revalidate(requestId);
  return { success: true, delivery: outcomes.every(Boolean) ? "complete" : "partial" };
}
