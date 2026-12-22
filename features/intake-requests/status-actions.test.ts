import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOneOfWorkspaces: vi.fn(), rpc: vi.fn(), from: vi.fn(), createServerSupabaseClient: vi.fn(), viewAsWriteBlockMessage: vi.fn(),
  createAuthIdentityAndSendActivation: vi.fn(), recordInvitationDelivery: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireOneOfWorkspaces }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createServerSupabaseClient }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("@/features/people/invitation-delivery", () => ({ createAuthIdentityAndSendActivation: mocks.createAuthIdentityAndSendActivation }));
vi.mock("@/features/people/invitation-actions", () => ({ recordInvitationDelivery: mocks.recordInvitationDelivery }));

import { correctIntakeRequestReviewStatus, sendIntakeRequestInvite } from "./status-actions";

describe("Intake Couple invitation action authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createServerSupabaseClient.mockResolvedValue({ rpc: mocks.rpc, from: mocks.from });
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
  });

  it("requires an Admin or Campus Lead workspace and does not call the invite RPC when authorization rejects", async () => {
    mocks.requireOneOfWorkspaces.mockRejectedValue(new Error("forbidden"));

    await expect(sendIntakeRequestInvite("request-a")).rejects.toThrow("forbidden");
    expect(mocks.requireOneOfWorkspaces).toHaveBeenCalledWith(["admin", "campus_lead"], "/intake-requests");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([["admin"], ["super_admin"], ["campus_lead"]] as const)("continues to use the idempotent existing Intake invitation RPC for %s", async (role) => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: [role] });
    mocks.rpc.mockResolvedValue({ data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: false }, error: null });

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith("invite_intake_request", { target_request_id: "request-a" });
  });

  it("uses the Campus Lead scoped invitation projection and recorder for delivery", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "invite_intake_request") return { data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: true }, error: null };
      if (name === "get_campus_lead_pending_group_invitations") return { data: [
        { invitation_id: "invite-a", email: "one@example.com" }, { invitation_id: "invite-b", email: "two@example.com" },
      ], error: null };
      return { error: null };
    });
    mocks.createAuthIdentityAndSendActivation.mockResolvedValue({ success: true, authUserId: null });
    mocks.recordInvitationDelivery.mockResolvedValue(true);

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true, delivery: "complete" });
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_pending_group_invitations", { target_group_id: "group-a" });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-a", expect.anything(), "campus_lead");
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-b", expect.anything(), "campus_lead");
  });

  it("uses the existing organization-scoped read and delivery recorder for Admin", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["admin"] });
    mocks.rpc.mockResolvedValue({ data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: true }, error: null });
    mocks.from.mockReturnValue({ select: () => ({ in: async () => ({ data: [{ id: "invite-a", email: "one@example.com" }, { id: "invite-b", email: "two@example.com" }], error: null }) }) });
    mocks.createAuthIdentityAndSendActivation.mockResolvedValue({ success: true, authUserId: null });
    mocks.recordInvitationDelivery.mockResolvedValue(true);

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true, delivery: "complete" });
    expect(mocks.from).toHaveBeenCalledWith("invitations");
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-a", expect.anything(), "admin");
  });

  it("reports partial provider failure after recording both partner outcomes", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockImplementation(async (name: string) => name === "invite_intake_request"
      ? { data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: true }, error: null }
      : { data: [{ invitation_id: "invite-a", email: "one@example.com" }, { invitation_id: "invite-b", email: "two@example.com" }], error: null });
    mocks.createAuthIdentityAndSendActivation
      .mockResolvedValueOnce({ success: true, authUserId: "user-a" })
      .mockResolvedValueOnce({ success: false, authUserId: null, category: "provider_unavailable" });
    mocks.recordInvitationDelivery.mockResolvedValue(true);

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true, delivery: "partial" });
    expect(mocks.createAuthIdentityAndSendActivation).toHaveBeenCalledTimes(2);
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledTimes(2);
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-a", expect.anything(), "campus_lead");
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-b", expect.anything(), "campus_lead");
  });

  it("converts a thrown provider failure to partial success and records a retryable failure", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockImplementation(async (name: string) => name === "invite_intake_request"
      ? { data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: true }, error: null }
      : { data: [{ invitation_id: "invite-a", email: "one@example.com" }, { invitation_id: "invite-b", email: "two@example.com" }], error: null });
    mocks.createAuthIdentityAndSendActivation.mockRejectedValue(new Error("provider request failed"));
    mocks.recordInvitationDelivery.mockResolvedValue(true);

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true, delivery: "partial" });
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledWith(expect.anything(), "invite-a", {
      success: false, authUserId: null, category: "provider_unavailable",
    }, "campus_lead");
    expect(mocks.recordInvitationDelivery).toHaveBeenCalledTimes(2);
  });

  it("refreshes persisted invitation state and returns partial success when delivery preparation fails", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockImplementation(async (name: string) => name === "invite_intake_request"
      ? { data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: true }, error: null }
      : { data: null, error: { message: "projection unavailable" } });
    const { revalidatePath } = await import("next/cache");

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true, delivery: "partial" });
    expect(revalidatePath).toHaveBeenCalledWith("/intake-requests/request-a");
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.recordInvitationDelivery).not.toHaveBeenCalled();
  });

  it("does not create or deliver on a denied cross-campus request", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "not authorized for this Intake Request" } });

    await expect(sendIntakeRequestInvite("cross-campus-request")).resolves.toEqual({ error: "Unable to create this Couple invitation. Review the request and try again." });
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("does not retry delivery when the idempotent RPC reports invitations already exist", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockResolvedValue({ data: { invitation_ids: ["invite-a", "invite-b"], group_id: "group-a", created: false }, error: null });

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true });
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.recordInvitationDelivery).not.toHaveBeenCalled();
  });

  it("blocks invitation creation during View As before calling the RPC", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["admin"] });
    mocks.viewAsWriteBlockMessage.mockResolvedValue("View As is read-only.");
    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ error: "View As is read-only." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires an Admin or Campus Lead workspace and does not call the correction RPC when unauthorized", async () => {
    mocks.requireOneOfWorkspaces.mockRejectedValue(new Error("forbidden"));

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).rejects.toThrow("forbidden");
    expect(mocks.requireOneOfWorkspaces).toHaveBeenCalledWith(["admin", "campus_lead"], "/intake-requests");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([["ready_for_review", "campus_lead"], ["under_review", "admin"], ["under_review", "super_admin"]] as const)("calls only the narrow correction RPC for %s as %s", async (targetStatus, role) => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: [role] });
    mocks.rpc.mockResolvedValue({ error: null });

    await expect(correctIntakeRequestReviewStatus("request-a", targetStatus)).resolves.toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith("correct_intake_request_review_status", {
      target_request_id: "request-a",
      target_status: targetStatus,
    });
  });

  it("leaves Campus Lead campus authorization and cross-campus denial to the canonical RPC guard", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"] });
    mocks.rpc.mockResolvedValue({ error: { message: "not authorized for this Intake Request" } });

    await expect(correctIntakeRequestReviewStatus("cross-campus-request", "ready_for_review")).resolves.toEqual({ error: "Unable to correct this request status. It may have changed or may no longer be eligible." });
    expect(mocks.rpc).toHaveBeenCalledWith("correct_intake_request_review_status", {
      target_request_id: "cross-campus-request",
      target_status: "ready_for_review",
    });
  });

  it("blocks writes while View As is active", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["admin"] });
    mocks.viewAsWriteBlockMessage.mockResolvedValue("View As is read-only.");

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).resolves.toEqual({ error: "View As is read-only." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns safe failure feedback when the database rejects a stale or blocked correction", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["admin"] });
    mocks.rpc.mockResolvedValue({ error: { message: "status changed" } });

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).resolves.toEqual({ error: "Unable to correct this request status. It may have changed or may no longer be eligible." });
  });
});
