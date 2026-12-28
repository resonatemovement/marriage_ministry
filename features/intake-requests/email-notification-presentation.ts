import type { IntakeEmailRecipient } from "./email-notification-data";
import type { IntakeCoupleInvitationStatus } from "./couple-invitation-data";

export function intakeDeliveryStatusLabel(status: string, errorCategory: string | null) {
  if (status === "failed" && errorCategory === "routing_blocked") return "Blocked by email routing policy";
  if (status === "sent") return "Accepted by provider · delivery not confirmed";
  if (status === "pending" && errorCategory === "provider_outcome_unknown") return "Provider outcome unknown · check before retrying";
  if (status === "pending") return "In progress · awaiting provider response";
  if (status === "delivered") return "Delivered";
  if (status === "delayed") return "Delivery delayed";
  if (status === "bounced") return "Bounced";
  if (status === "complained") return "Marked as spam";
  if (status === "suppressed") return "Suppressed by provider";
  if (status === "no_email") return "No email address";
  if (status === "failed") return "Failed";
  return "Unknown status";
}

export function deliverySummary(recipients: IntakeEmailRecipient[], individual: boolean) {
  if (!recipients.length) return "Recipient details unavailable";
  const actual = recipients.map((recipient) => ({ recipient, attempt: recipient.attempts.at(-1) }));
  if (individual) return actual.map(({ recipient, attempt }) => `${recipient.label}: ${attempt ? intakeDeliveryStatusLabel(attempt.status, attempt.errorCategory) : "Not sent"}`).join(" · ");
  const counts = new Map<string, number>();
  for (const { attempt } of actual) {
    const status = attempt ? intakeDeliveryStatusLabel(attempt.status, attempt.errorCategory) : "Not sent";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return `${recipients.length} recipient${recipients.length === 1 ? "" : "s"} · ${[...counts].map(([status, count]) => `${count} ${status}`).join(" · ")}`;
}

export function invitationSummary(hasInvitedCouple: boolean, invitations: IntakeCoupleInvitationStatus[] | null, canInvite: boolean) {
  if (!canInvite) return "Managed by Admin";
  if (!hasInvitedCouple) return "Not created";
  if (!invitations) return "Status unavailable";
  if (!invitations.length) return "No invitation records available";
  const counts = new Map<string, number>();
  for (const invitation of invitations) counts.set(invitation.status, (counts.get(invitation.status) ?? 0) + 1);
  return [...counts].map(([status, count]) => `${count} ${status}`).join(" · ");
}
