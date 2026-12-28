import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sendDeliveryAttempt } from "./delivery";
import { mapResendFailure } from "./provider-errors";
import { eligibleAdminRecipients, eligibleIntakeRecipients } from "./recipients";
import { renderAdminIntakeSubmittedEmail, renderCoupleIntakeSubmittedEmail } from "./templates";
import type { DeliveryStore, EmailMessage, EmailProvider } from "./types";

const message = { to: "person@example.test", subject: "Subject", text: "Text", html: "<p>Text</p>" };
const input = { eventType: "intake.submitted" as const, relatedEntityType: "intake_request" as const, relatedEntityId: "e5a8c860-253c-4afc-a6dd-208c987e3e09", templateKey: "intake_submitted_couple_email" as const, channel: "email" as const, recipientProfileId: null, recipientEmail: message.to, message };
const productionIdentity = { nodeEnv: "production", vercel: "1", vercelEnv: "production", vercelProjectId: "production-project", supabaseUrl: "https://productionref.supabase.co", productionVercelProjectId: "production-project", productionSupabaseProjectRef: "productionref" };

function store(): DeliveryStore & { sent: string[]; failed: string[] } {
  const sent: string[] = []; const failed: string[] = [];
  return { sent, failed, create: async () => "delivery-id", markSent: async () => { sent.push("delivery-id"); }, markFailed: async () => { failed.push("delivery-id"); } };
}

describe("intake notifications", () => {
  it("deduplicates active Admin and Super Admin email recipients", () => {
    expect(eligibleAdminRecipients([
      { id: "one", email: "admin@example.test", status: "active", profile_roles: [{ role: "admin" }, { role: "super_admin" }] },
      { id: "two", email: "ADMIN@example.test", status: "active", profile_roles: [{ role: "super_admin" }] },
      { id: "three", email: "inactive@example.test", status: "deactivated", profile_roles: [{ role: "admin" }] },
      { id: "four", email: "coach@example.test", status: "active", profile_roles: [{ role: "coach" }] },
    ])).toEqual([{ profileId: "one", email: "admin@example.test" }]);
  });

  it("adds only active Campus Leads assigned to the Intake campus and deduplicates multi-role recipients", () => {
    expect(eligibleIntakeRecipients([
      { id: "admin", email: "admin@example.test", status: "active", profile_roles: [{ role: "admin" }], campus_lead_assignments: null },
      { id: "lead-a", email: "lead@example.test", status: "active", profile_roles: [{ role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "campus-a", ended_at: null }] },
      { id: "lead-b", email: "other@example.test", status: "active", profile_roles: [{ role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "campus-b", ended_at: null }] },
      { id: "ended", email: "ended@example.test", status: "active", profile_roles: [{ role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "campus-a", ended_at: "2026-01-01" }] },
      { id: "inactive", email: "inactive@example.test", status: "deactivated", profile_roles: [{ role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "campus-a", ended_at: null }] },
      { id: "multi", email: " ADMIN@example.test ", status: "active", profile_roles: [{ role: "super_admin" }, { role: "campus_lead" }], campus_lead_assignments: [{ campus_id: "campus-a", ended_at: null }] },
    ], "campus-a")).toEqual([
      { profileId: "admin", email: "admin@example.test" },
      { profileId: "lead-a", email: "lead@example.test" },
    ]);
  });

  it("renders the branded Admin email, escapes HTML variables, and preserves its plain-text fallback", () => {
    const variables = { coupleName: 'Avery & Blair <script>alert("x")</script>', relationshipStatus: "Married", campusName: "North & <East>", submittedDate: "Sep 9, 2026", requestedSupport: "Lay counselor", reviewUrl: "https://example.test/intake-requests/id?from=admin&view=full" };
    const rendered = renderAdminIntakeSubmittedEmail(variables, "admin@example.test");
    expect(rendered.subject).toBe('New Marriage Ministry Counseling Request — Avery & Blair <script>alert("x")</script>');
    expect(rendered.to).toBe("admin@example.test");
    expect(rendered.text).toBe('A new counseling request has been submitted.\n\nCouple: Avery & Blair <script>alert("x")</script>\nRelationship status: Married\nCampus: North & <East>\nSubmitted: Sep 9, 2026\nRequested support: Lay counselor\n\nReview Intake Request: https://example.test/intake-requests/id?from=admin&view=full');
    expect(rendered.html).toContain("logo-email.png");
    expect(rendered.html).toContain('alt="Resonate Marriage Ministry logo"');
    expect(rendered.html).toContain("Arial,Helvetica,sans-serif");
    expect(rendered.html).toContain("background-color:#f7f7f5");
    expect(rendered.html).toContain("max-width:560px");
    expect(rendered.html).toContain("#70452c");
    expect(rendered.html).toContain("Avery &amp; Blair &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(rendered.html).toContain("North &amp; &lt;East&gt;");
    expect(rendered.html).toContain('href="https://example.test/intake-requests/id?from=admin&amp;view=full"');
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("A new counseling request has been submitted.");
    expect(rendered.html).toContain("Relationship status:");
    expect(rendered.html).toContain("Requested support:");
    expect(rendered.html).toContain("Review Intake Request");
  });

  it("renders the branded couple receipt, escapes the name, and preserves subject and plain text", () => {
    const firstName = `Avery <img src=x onerror="alert('x')"> & Friends`;
    const rendered = renderCoupleIntakeSubmittedEmail({ firstName }, "avery@example.test");
    expect(rendered.subject).toBe("We received your counseling request");
    expect(rendered.to).toBe("avery@example.test");
    expect(rendered.text).toBe(`Hi ${firstName},\n\nThank you for reaching out to Resonate Marriage Ministry.\n\nYour counseling request has been received successfully. Our Marriage Ministry team will review the information you and your partner submitted and will contact you about the appropriate next steps.\n\nThere is nothing else you need to do at this time.\n\nResonate Marriage Ministry`);
    expect(rendered.html).toContain("logo-email.png");
    expect(rendered.html).toContain('alt="Resonate Marriage Ministry logo"');
    expect(rendered.html).toContain("Arial,Helvetica,sans-serif");
    expect(rendered.html).toContain("background-color:#f7f7f5");
    expect(rendered.html).toContain("max-width:560px");
    expect(rendered.html).toContain("#70452c");
    expect(rendered.html).toContain("Hi Avery &lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; Friends,");
    expect(rendered.html).not.toContain("<img src=x");
    expect(rendered.html).toContain("Your counseling request has been received successfully.");
    expect(rendered.html).toContain("There is nothing else you need to do at this time.");
  });

  it("records one provider failure without preventing other deliveries", async () => {
    const failedStore = store(); const sentStore = store();
    const failure: EmailProvider = { send: async () => ({ success: false, errorCategory: "provider_unavailable", errorMessage: "Unavailable" }) };
    const success: EmailProvider = { send: async () => ({ success: true, providerMessageId: "message-id" }) };
    await Promise.all([sendDeliveryAttempt(input, failedStore, failure, productionIdentity), sendDeliveryAttempt(input, sentStore, success, productionIdentity)]);
    expect(failedStore.failed).toEqual(["delivery-id"]);
    expect(sentStore.sent).toEqual(["delivery-id"]);
  });

  it("adds delivery correlation tags to Intake mail for signed provider webhook tracking", async () => {
    let sentMessage: EmailMessage | null = null;
    const provider: EmailProvider = { send: async (sent) => { sentMessage = sent; return { success: true, providerMessageId: "message-id" }; } };
    await sendDeliveryAttempt(input, store(), provider, productionIdentity);
    expect(sentMessage).toMatchObject({ tags: [
      { name: "notification_id", value: "delivery-id" },
      { name: "notification_delivery_id", value: "delivery-id" },
      { name: "notification_type", value: "intake_notification" },
    ] });
  });

  it("records blocked routing without invoking Resend or marking delivery as sent", async () => {
    const failed: { id: string; category: string; message: string }[] = [];
    const blockedStore: DeliveryStore = {
      create: async () => "delivery-blocked",
      markSent: async () => { throw new Error("blocked routes cannot be marked sent"); },
      markFailed: async (id, category, errorMessage) => { failed.push({ id, category, message: errorMessage }); },
    };
    const send = vi.fn(async () => ({ success: true as const, providerMessageId: "must-not-send" }));
    await sendDeliveryAttempt(input, blockedStore, { send }, { nodeEnv: "test", supabaseUrl: "https://unknown.supabase.co" });
    expect(send).not.toHaveBeenCalled();
    expect(failed).toEqual([{ id: "delivery-blocked", category: "routing_blocked", message: expect.stringContaining("environment_identity_unverified") }]);
  });

  it("maps provider errors to a safe category", () => {
    expect(mapResendFailure(new Error("recipient is invalid: person@example.test"))).toMatchObject({ success: false, errorCategory: "invalid_recipient", errorMessage: expect.not.stringContaining("person@example.test") });
    expect(mapResendFailure({ message: "The from address is not verified" })).toMatchObject({ success: false, errorCategory: "configuration", errorMessage: "The from address is not verified" });
  });
});
