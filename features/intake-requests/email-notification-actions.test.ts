import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireWorkspace: vi.fn(), viewAsWriteBlockMessage: vi.fn(), serverClient: vi.fn(), serviceClient: vi.fn(), providerSend: vi.fn(), deliverRoutedEmail: vi.fn(), requestDetail: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireWorkspace }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.serverClient }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: mocks.serviceClient }));
vi.mock("@/features/notifications/provider", () => ({ createResendEmailProvider: () => ({ send: mocks.providerSend }) }));
vi.mock("@/features/notifications/email-routing-policy", () => ({ deliverRoutedEmail: mocks.deliverRoutedEmail }));
vi.mock("./queries", () => ({ getIntakeRequestDetail: mocks.requestDetail }));

import { sendIntakeEmailNotification } from "./email-notification-actions";

const requestId = "e5a8c860-253c-4afc-a6dd-208c987e3e09";
const deliveryId = "a2a8c860-253c-4afc-a6dd-208c987e3e09";
const request = {
  id: requestId,
  submittedAt: "2026-12-06T12:00:00.000Z",
  relationshipStatus: "married",
  campusName: "North Campus",
  campusOther: null,
  requestedSupport: ["lay_counselor"],
  people: [
    { id: "one", personPosition: "requester" as const, firstName: "Avery", lastName: "Example", gender: null, email: "avery@example.test", phone: "", city: "", resonateConnections: [] },
    { id: "two", personPosition: "partner" as const, firstName: "Blair", lastName: "Example", gender: null, email: "blair@example.test", phone: "", city: "", resonateConnections: [] },
  ],
};

function serviceClient(options: { statusError?: boolean } = {}) {
  const updates: Record<string, unknown>[] = [];
  return {
    updates,
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => {
        updates.push({ table, ...values });
        const query = {
          eq: () => query,
          select: () => query,
          maybeSingle: async () => options.statusError ? { data: null, error: { message: "db error" } } : { data: { id: deliveryId }, error: null },
        };
        return query;
      },
    }),
  };
}

function authClient(claim: unknown, error: { message: string } | null = null) {
  const calls: Record<string, unknown>[] = [];
  return { calls, rpc: async (_name: string, args: Record<string, unknown>) => { calls.push(args); return { data: claim, error }; } };
}

const createdClaim = (email: string, firstName: string) => ({ created: true, delivery_id: deliveryId, recipient_email: email, first_name: firstName, attempt_number: 2 });

describe("sendIntakeEmailNotification", () => {
  const originalAppUrl = process.env.APP_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_URL = "https://marriage-ministry-dev.vercel.app";
    mocks.requireWorkspace.mockResolvedValue({ id: "admin" });
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
    mocks.requestDetail.mockResolvedValue(request);
    mocks.providerSend.mockResolvedValue({ success: true, providerMessageId: "provider-message-id" });
    mocks.deliverRoutedEmail.mockImplementation(async (message, provider) => ({
      decision: { environment: "production", outcome: "production", intendedRecipients: [message.to], routedRecipients: [message.to], reason: null },
      result: await provider.send(message),
    }));
  });
  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  });

  it("sends requester and partner receipts independently using RPC-resolved recipients", async () => {
    const requesterAuth = authClient(createdClaim("avery@example.test", "Avery"));
    const partnerAuth = authClient(createdClaim("blair@example.test", "Blair"));
    const requesterService = serviceClient();
    const partnerService = serviceClient();
    mocks.serverClient.mockResolvedValueOnce(requesterAuth).mockResolvedValueOnce(partnerAuth);
    mocks.serviceClient.mockReturnValueOnce(requesterService).mockReturnValueOnce(partnerService);

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ success: true });
    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "partner" })).resolves.toEqual({ success: true });

    expect(requesterAuth.calls[0]).toMatchObject({ target_recipient_kind: "requester", target_staff_profile_id: null });
    expect(partnerAuth.calls[0]).toMatchObject({ target_recipient_kind: "partner", target_staff_profile_id: null });
    expect(mocks.providerSend.mock.calls.map(([message]) => (message as { to: string }).to)).toEqual(["avery@example.test", "blair@example.test"]);
    expect(mocks.providerSend.mock.calls[0]?.[0]).toMatchObject({ tags: expect.arrayContaining([{ name: "notification_delivery_id", value: deliveryId }, { name: "notification_type", value: "intake_resend" }]) });
    expect(requesterService.updates[0]).toMatchObject({ status: "sent", provider_message_id: "provider-message-id" });
    expect(partnerService.updates[0]).toMatchObject({ status: "sent", provider_message_id: "provider-message-id" });
  });

  it("sends staff notifications only to the database-resolved staff profile and reuses the branded template", async () => {
    const auth = authClient(createdClaim("staff@example.test", "Morgan"));
    mocks.serverClient.mockResolvedValue(auth);
    mocks.serviceClient.mockReturnValue(serviceClient());

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "staff", staffProfileId: "f5a8c860-253c-4afc-a6dd-208c987e3e09" })).resolves.toEqual({ success: true });

    expect(auth.calls[0]).toMatchObject({ target_recipient_kind: "staff", target_staff_profile_id: "f5a8c860-253c-4afc-a6dd-208c987e3e09" });
    expect(mocks.providerSend).toHaveBeenCalledWith(expect.objectContaining({ to: "staff@example.test", html: expect.stringContaining("logo-email.png"), text: expect.stringContaining("A new counseling request has been submitted.") }));
  });

  it("does not send when the server reports a concurrent or recent duplicate", async () => {
    mocks.serverClient.mockResolvedValue(authClient({ created: false, reason: "pending" }));

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toMatchObject({ error: expect.stringContaining("already in progress") });
    expect(mocks.providerSend).not.toHaveBeenCalled();
    expect(mocks.serviceClient).not.toHaveBeenCalled();
  });

  it("does not trust an absent or invalid recipient returned by the authoritative claim", async () => {
    const auth = authClient(null, { message: "Intake notification recipient email is missing or invalid" });
    mocks.serverClient.mockResolvedValue(auth);

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ error: "The saved recipient email is missing or invalid." });
    expect(mocks.providerSend).not.toHaveBeenCalled();
    expect(mocks.serviceClient).not.toHaveBeenCalled();
  });

  it("records a provider rejection and returns a safe failure", async () => {
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("avery@example.test", "Avery")));
    const service = serviceClient();
    mocks.serviceClient.mockReturnValue(service);
    mocks.providerSend.mockResolvedValue({ success: false, errorCategory: "invalid_recipient", errorMessage: "invalid avery@example.test", deliveryCertainty: "rejected" });

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ error: "The saved recipient email was rejected as invalid. No email was delivered." });
    expect(service.updates[0]).toMatchObject({ status: "failed", error_category: "invalid_recipient" });
  });

  it("records an unauthorized environment route as blocked and never invokes the provider", async () => {
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("avery@example.test", "Avery")));
    const service = serviceClient();
    mocks.serviceClient.mockReturnValue(service);
    mocks.deliverRoutedEmail.mockResolvedValue({
      decision: { environment: "unknown", outcome: "blocked", intendedRecipients: ["avery@example.test"], routedRecipients: [], reason: "environment_identity_unverified" },
      result: { success: false, errorCategory: "routing_blocked", errorMessage: "Email delivery is blocked.", deliveryCertainty: "rejected" },
    });

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ error: "No email was sent because this environment is not authorized to route the recipient." });
    expect(mocks.providerSend).not.toHaveBeenCalled();
    expect(service.updates[0]).toMatchObject({ status: "failed", error_category: "routing_blocked" });
  });

  it("keeps an unknown provider outcome pending to block unsafe retries", async () => {
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("avery@example.test", "Avery")));
    const service = serviceClient();
    mocks.serviceClient.mockReturnValue(service);
    mocks.providerSend.mockResolvedValue({ success: false, errorCategory: "provider_unavailable", errorMessage: "timeout", deliveryCertainty: "unknown" });

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toMatchObject({ uncertain: true });
    expect(service.updates[0]).toMatchObject({ error_category: "provider_outcome_unknown" });
    expect(service.updates[0]).not.toHaveProperty("status");
  });

  it("reports provider acceptance honestly when the delivery status update fails", async () => {
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("avery@example.test", "Avery")));
    mocks.serviceClient.mockReturnValue(serviceClient({ statusError: true }));

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toMatchObject({ uncertain: true, error: expect.stringContaining("provider accepted") });
    expect(mocks.providerSend).toHaveBeenCalledOnce();
  });

  it("does not reach claim or provider when server workspace authorization rejects", async () => {
    mocks.requireWorkspace.mockRejectedValue(new Error("unauthorized"));

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).rejects.toThrow("unauthorized");
    expect(mocks.serverClient).not.toHaveBeenCalled();
    expect(mocks.providerSend).not.toHaveBeenCalled();
  });

  it("blocks receipt and staff email resends during View As before loading or claiming a recipient", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("Changes are disabled while viewing as another user.");

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ error: "Changes are disabled while viewing as another user." });
    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "staff", staffProfileId: "f5a8c860-253c-4afc-a6dd-208c987e3e09" })).resolves.toEqual({ error: "Changes are disabled while viewing as another user." });

    expect(mocks.requestDetail).not.toHaveBeenCalled();
    expect(mocks.serverClient).not.toHaveBeenCalled();
    expect(mocks.serviceClient).not.toHaveBeenCalled();
    expect(mocks.providerSend).not.toHaveBeenCalled();
  });

  it.each(["admin", "campus_lead"] as const)("keeps normal %s notification resend eligible", async (workspace) => {
    mocks.requireWorkspace.mockResolvedValue({ id: workspace, workspace });
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("avery@example.test", "Avery")));
    mocks.serviceClient.mockReturnValue(serviceClient());

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "requester" })).resolves.toEqual({ success: true });

    expect(mocks.requireWorkspace).toHaveBeenCalledWith(["admin", "campus_lead"], "/intake-requests");
    expect(mocks.providerSend).toHaveBeenCalledOnce();
  });

  it("records missing APP_URL as a failed attempt without sending", async () => {
    delete process.env.APP_URL;
    mocks.serverClient.mockResolvedValue(authClient(createdClaim("staff@example.test", "Morgan")));
    const service = serviceClient();
    mocks.serviceClient.mockReturnValue(service);

    await expect(sendIntakeEmailNotification({ requestId, recipientKind: "staff", staffProfileId: "f5a8c860-253c-4afc-a6dd-208c987e3e09" })).resolves.toEqual({ error: "Email configuration is incomplete. No email was sent." });
    expect(service.updates[0]).toMatchObject({ status: "failed", error_category: "configuration" });
    expect(mocks.providerSend).not.toHaveBeenCalled();
  });
});
