import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireWorkspace: vi.fn(), rpc: vi.fn(), createServerSupabaseClient: vi.fn(), viewAsWriteBlockMessage: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: vi.fn(), requireWorkspace: mocks.requireWorkspace }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createServerSupabaseClient }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("@/features/people/invitation-delivery", () => ({ createAuthIdentityAndSendActivation: vi.fn() }));
vi.mock("@/features/people/invitation-actions", () => ({ recordInvitationDelivery: vi.fn() }));

import { correctIntakeRequestReviewStatus, sendIntakeRequestInvite } from "./status-actions";

describe("Intake Couple invitation action authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createServerSupabaseClient.mockResolvedValue({ rpc: mocks.rpc });
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
  });

  it("requires the existing Admin workspace and does not call the invite RPC when authorization rejects", async () => {
    mocks.requireWorkspace.mockRejectedValue(new Error("forbidden"));

    await expect(sendIntakeRequestInvite("request-a")).rejects.toThrow("forbidden");
    expect(mocks.requireWorkspace).toHaveBeenCalledWith("admin", "/intake-requests");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("continues to use the idempotent existing Intake invitation RPC for authorized Admins", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"] });
    mocks.rpc.mockResolvedValue({ data: { invitation_ids: [], created: false }, error: null });

    await expect(sendIntakeRequestInvite("request-a")).resolves.toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith("invite_intake_request", { target_request_id: "request-a" });
  });

  it("requires the Admin workspace and does not call the correction RPC when unauthorized", async () => {
    mocks.requireWorkspace.mockRejectedValue(new Error("forbidden"));

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).rejects.toThrow("forbidden");
    expect(mocks.requireWorkspace).toHaveBeenCalledWith("admin", "/intake-requests");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(["ready_for_review", "under_review"] as const)("calls only the narrow correction RPC for %s", async (targetStatus) => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"] });
    mocks.rpc.mockResolvedValue({ error: null });

    await expect(correctIntakeRequestReviewStatus("request-a", targetStatus)).resolves.toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith("correct_intake_request_review_status", {
      target_request_id: "request-a",
      target_status: targetStatus,
    });
  });

  it("blocks writes while View As is active", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"] });
    mocks.viewAsWriteBlockMessage.mockResolvedValue("View As is read-only.");

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).resolves.toEqual({ error: "View As is read-only." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns safe failure feedback when the database rejects a stale or blocked correction", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"] });
    mocks.rpc.mockResolvedValue({ error: { message: "status changed" } });

    await expect(correctIntakeRequestReviewStatus("request-a", "ready_for_review")).resolves.toEqual({ error: "Unable to correct this request status. It may have changed or may no longer be eligible." });
  });
});
