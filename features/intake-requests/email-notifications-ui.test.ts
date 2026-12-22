import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { formatMeetingNotificationTime } from "@/features/counseling-sessions/meeting-date-time";
import { deliverySummary, invitationSummary } from "./email-notification-presentation";

const component = readFileSync("features/intake-requests/email-notifications-section.tsx", "utf8");
const panel = readFileSync("features/intake-requests/emails-invitations-panel.tsx", "utf8");
const presentation = readFileSync("features/intake-requests/email-notification-presentation.ts", "utf8");
const invitations = readFileSync("features/intake-requests/couple-account-invitations-section.tsx", "utf8");
const data = readFileSync("features/intake-requests/email-notification-data.ts", "utf8");

describe("Intake email notification presentation", () => {
  it("groups couple receipts and staff in compact rows and keeps invitations separate", () => {
    expect(panel).toContain('label="Couple Receipts"');
    expect(panel).toContain('label="Staff Notifications"');
    expect(panel).toContain('label="Couple Invitations"');
    expect(panel).toContain("Manage Emails &amp; Invitations");
    expect(panel).toContain("deliverySummary(coupleRecipients, true)");
    expect(panel).toContain("invitationSummary(props.hasInvitedCouple, props.invitations, props.canInvite)");
    expect(invitations).not.toContain("Create Couple Invitations");
    expect(invitations).toContain("Initial invitations are available in Manage Request.");
    expect(invitations).toContain("Resend Invitation");
    expect(component).toContain("divide-y divide-border");
    expect(component).toContain("md:grid-cols-[minmax(14rem,1fr)_16rem]");
    expect(component).toContain("break-words text-xs text-text-muted");
    expect(component).not.toContain("break-all");
    expect(component).toContain("rounded-md border border-border bg-white px-2.5 text-xs");
    expect(component).toContain("Resend this Couple receipt email?");
    expect(component).toContain("Resend Receipt");
    expect(invitations).toContain("Resend Invitation");
  });

  it("uses one wide Sheet with accessible tabs and inline attempt history", () => {
    expect(panel).toContain("<Sheet open={open} onOpenChange={setOpen}");
    expect(panel).toContain("sm:max-w-[640px]");
    expect(panel).toContain("overflow-y-auto");
    expect(panel).toContain('useState<Tab>("receipts")');
    expect(panel).toContain('aria-label="Email and invitation management"');
    expect(panel).toContain('<TabsTrigger value="invitations"');
    expect(component).not.toContain("@/components/ui/sheet");
    expect(component).toContain("View History");
    expect(component).toContain("aria-expanded={expanded}");
    expect(component).toContain("aria-label={`Email history for ${recipient.label}`}");
  });

  it("uses concise recipient wording and preserves eligibility from server data", () => {
    expect(data).toContain('label: kind === "requester" ? "Requester" : "Partner"');
    expect(component).toContain("{recipient.eligible ? <button");
    expect(component).toContain("disabled={pending}");
    expect(component).toContain("AlertDialogTitle");
  });

  it("shows invitation details only for callers with invitation capability and keeps the selected tab controlled", () => {
    expect(panel).toContain("value={tab} onValueChange=");
    expect(panel).toContain('<TabsTrigger value="invitations"');
    expect(panel).toContain("props.canInvite ? <CoupleAccountInvitationsSection");
    expect(panel).toContain("managed by Admin users");
    expect(invitations).toContain("invitation?.status === \"pending\"");
    expect(invitations).not.toContain("Create Couple Invitations");
    expect(invitations).toContain("ResendInvitationButton");
  });

  it("summarizes only recorded delivery and invitation states", () => {
    expect(deliverySummary([
      { key: "requester", kind: "requester", staffProfileId: null, label: "Requester", email: "requester@example.test", eligible: true, attempts: [{ id: "one", attemptNumber: 1, status: "delivered", errorCategory: null, createdAt: "2026-12-01T12:00:00Z" }] },
      { key: "partner", kind: "partner", staffProfileId: null, label: "Partner", email: "partner@example.test", eligible: true, attempts: [{ id: "two", attemptNumber: 1, status: "sent", errorCategory: null, createdAt: "2026-12-01T12:00:00Z" }] },
    ], true)).toBe("Requester: Delivered · Partner: Accepted by provider · delivery not confirmed");
    expect(invitationSummary(true, [
      { personId: "one", invitationId: "invite-one", status: "pending" },
      { personId: "two", invitationId: "invite-two", status: "accepted" },
    ], true)).toBe("1 pending · 1 accepted");
    expect(invitationSummary(true, null, true)).toBe("Status unavailable");
    expect(invitationSummary(true, null, false)).toBe("Managed by Admin");
  });

  it("distinguishes provider acceptance, confirmed delivery, and provider suppression", () => {
    expect(presentation).toContain('return "Accepted by provider · delivery not confirmed"');
    expect(presentation).toContain('if (status === "delivered") return "Delivered"');
    expect(presentation).toContain('if (status === "suppressed") return "Suppressed by provider"');
    expect(component).toContain("The provider marked this attempt as suppressed");
    expect(component).toContain("future delivery is not guaranteed");
  });

  it("formats attempt times in Pacific time across standard and daylight time", () => {
    expect(formatMeetingNotificationTime("2026-01-15T20:00:00.000Z")).toBe("Jan 15 at 12:00 PM");
    expect(formatMeetingNotificationTime("2026-07-15T19:00:00.000Z")).toBe("Jul 15 at 12:00 PM");
    expect(component).toContain("formatMeetingNotificationTime(latest.createdAt)");
    expect(component).not.toContain("UTC");
  });
});
