"use server";

import { revalidatePath } from "next/cache";

import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { orderCouplePartners } from "@/features/people/partner-order";
import { createResendEmailProvider } from "@/features/notifications/provider";
import { deliverRoutedEmail } from "@/features/notifications/email-routing-policy";
import { renderAdminIntakeSubmittedEmail, renderCoupleIntakeSubmittedEmail } from "@/features/notifications/templates";
import type { EmailMessage, ProviderSendResult } from "@/features/notifications/types";

import type { IntakeEmailRecipientKind } from "./email-notification-data";
import { getIntakeRequestDetail } from "./queries";

type SendResult = { success: true } | { error: string; uncertain?: boolean };
type Claim = { created: boolean; reason?: "pending" | "recent"; delivery_id?: string; recipient_email?: string; first_name?: string; attempt_number?: number };
type RawClient = {
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => RawQuery;
};
type RawQuery = {
  update: (values: Record<string, unknown>) => RawQuery;
  eq: (column: string, value: string) => RawQuery;
  select: (columns: string) => RawQuery;
  maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
};

const relationshipLabels: Record<string, string> = { pre_engaged: "Pre-engaged", engaged: "Engaged", married: "Married" };
const supportLabels: Record<string, string> = { lay_counselor: "Lay counselor", professional_referral: "Professional referral" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function sendIntakeEmailNotification(input: { requestId: string; recipientKind: IntakeEmailRecipientKind; staffProfileId?: string | null }): Promise<SendResult> {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  if (!uuid.test(input.requestId) || !["requester", "partner", "staff"].includes(input.recipientKind)
    || (input.recipientKind === "staff" ? !input.staffProfileId || !uuid.test(input.staffProfileId) : Boolean(input.staffProfileId))) {
    return { error: "This email recipient is unavailable." };
  }

  // RLS-scoped read is checked before any service-role operation. The claim RPC
  // independently rechecks the caller and exact recipient inside PostgreSQL.
  const request = await getIntakeRequestDetail(input.requestId);
  if (!request) return { error: "This Intake Request is unavailable or outside your campus scope." };

  const authenticated = await createServerSupabaseClient() as unknown as RawClient;
  const { data, error: claimError } = await authenticated.rpc("claim_intake_notification_resend", {
    target_request_id: input.requestId,
    target_recipient_kind: input.recipientKind,
    target_staff_profile_id: input.staffProfileId ?? null,
  });
  if (claimError) return { error: claimError.message.includes("no longer eligible") ? "This staff recipient is no longer eligible to receive Intake notifications." : claimError.message.includes("missing or invalid") ? "The saved recipient email is missing or invalid." : "Unable to prepare an email attempt. Please refresh and try again." };
  const claim = data as Claim | null;
  if (!claim?.created) return { error: claim?.reason === "pending" ? "An email attempt is already in progress for this recipient. Refresh the history before trying again." : "An email was attempted for this recipient moments ago. Refresh the history before trying again." };
  if (!claim.delivery_id || !claim.recipient_email) return { error: "Unable to prepare an email attempt. Please refresh and try again." };

  const service = createServiceRoleSupabaseClient() as unknown as RawClient;
  const deliveryId = claim.delivery_id;
  const mark = async (values: Record<string, unknown>) => {
    const result = await service.from("notification_deliveries").update(values).eq("id", deliveryId).eq("status", "pending").select("id").maybeSingle();
    if (result.error || !result.data) throw new Error("delivery_status_persistence_failed");
  };

  let message: EmailMessage;
  try {
    if (input.recipientKind === "staff") {
      const appUrl = process.env.APP_URL;
      if (!appUrl) throw new Error("configuration_missing_app_url");
      const partners = orderCouplePartners(request.people);
      const coupleName = partners.map((person) => `${person.firstName} ${person.lastName}`).join(" & ");
      const submittedDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(request.submittedAt));
      const requestedSupport = request.requestedSupport.map((item) => supportLabels[item] ?? item).join(", ");
      message = renderAdminIntakeSubmittedEmail({
        coupleName,
        relationshipStatus: relationshipLabels[request.relationshipStatus] ?? request.relationshipStatus,
        campusName: request.campusName ?? request.campusOther ?? "Not provided",
        submittedDate,
        requestedSupport,
        reviewUrl: new URL(`/intake-requests/${request.id}`, appUrl).toString(),
      }, claim.recipient_email);
    } else {
      message = renderCoupleIntakeSubmittedEmail({ firstName: claim.first_name ?? "" }, claim.recipient_email);
    }
  } catch {
    try { await mark({ status: "failed", error_category: "configuration", error_message: "Intake notification configuration is incomplete or invalid.", failed_at: new Date().toISOString() }); }
    catch { console.error("Intake resend status update failed.", { stage: "configuration_failure", code: "delivery_status_persistence_failed" }); }
    return { error: "Email configuration is incomplete. No email was sent." };
  }

  message.tags = [
    ...(message.tags ?? []),
    { name: "notification_id", value: deliveryId },
    { name: "notification_delivery_id", value: deliveryId },
    { name: "notification_type", value: "intake_resend" },
  ];

  let result: ProviderSendResult;
  let routingBlocked = false;
  let routingReason: string | null = null;
  try {
    const routed = await deliverRoutedEmail(message, createResendEmailProvider());
    result = routed.result ?? { success: false, errorCategory: "routing_blocked", errorMessage: "Email routing did not return a delivery result.", deliveryCertainty: "rejected" };
    routingBlocked = routed.decision.outcome === "blocked";
    routingReason = routed.decision.reason;
  } catch {
    result = { success: false, errorCategory: "provider_unavailable", errorMessage: "Email provider request failed.", deliveryCertainty: "unknown" };
  }
  if (!result.success) {
    try {
      if (routingBlocked) {
        await mark({ status: "failed", error_category: "routing_blocked", error_message: `Email delivery blocked by routing policy (${routingReason ?? "unknown"}).`, failed_at: new Date().toISOString() });
      } else if (result.deliveryCertainty !== "rejected" && result.errorCategory !== "configuration") {
        await mark({ error_category: "provider_outcome_unknown", error_message: "Provider outcome is unknown; retry is blocked pending review." });
      } else {
        await mark({ status: "failed", error_category: result.errorCategory, error_message: result.errorMessage.slice(0, 500), failed_at: new Date().toISOString() });
      }
    } catch {
      console.error("Intake resend status update failed.", { stage: "provider_failure", code: "delivery_status_persistence_failed" });
      return { error: "The provider response could not be recorded. Refresh the delivery history before retrying.", uncertain: true };
    }
    return routingBlocked
      ? { error: "No email was sent because this environment is not authorized to route the recipient." }
      : result.deliveryCertainty !== "rejected" && result.errorCategory !== "configuration"
      ? { error: "The provider outcome is unknown. This recipient is temporarily blocked from another attempt while delivery is reviewed.", uncertain: true }
      : { error: safeProviderFailure(result) };
  }

  try {
    await mark({ status: "sent", provider_message_id: result.providerMessageId, sent_at: new Date().toISOString() });
  } catch {
    console.error("Intake resend status update failed.", { stage: "provider_accepted", code: "delivery_status_persistence_failed" });
    revalidatePath(`/intake-requests/${input.requestId}`);
    return { error: "The email provider accepted the message, but its delivery status could not be saved. Refresh before retrying.", uncertain: true };
  }

  revalidatePath(`/intake-requests/${input.requestId}`);
  return { success: true };
}

function safeProviderFailure(result: Extract<ProviderSendResult, { success: false }>) {
  if (result.errorCategory === "routing_blocked") return "Email delivery was blocked by the environment safety policy. No email was sent.";
  if (result.errorCategory === "invalid_recipient") return "The saved recipient email was rejected as invalid. No email was delivered.";
  if (result.errorCategory === "configuration") return "Email configuration was rejected. No email was delivered.";
  return "The email provider rejected the send attempt. Review the delivery history before retrying.";
}
