import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(), block: vi.fn(), client: vi.fn(), changeAuth: vi.fn(), createAuth: vi.fn(), sendExisting: vi.fn(), revalidate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.identity }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.block }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.client }));
vi.mock("./invitation-delivery", () => ({ correctPendingInvitationAuthIdentity: mocks.changeAuth, createAuthIdentityAndSendActivation: mocks.createAuth, sendActivationForExistingAuthIdentity: mocks.sendExisting }));

import { editPendingInvitation } from "./edit-pending-invitation";

function form(nextEmail = "lynda@example.test") {
  const data = new FormData();
  for (const [key, value] of Object.entries({ invitationId: "invite-1", expectedFirstName: "Lynda", expectedLastName: "Carter", expectedEmail: "lynda@example.test", firstName: "Lynda", lastName: "West", email: nextEmail })) data.set(key, value);
  return data;
}

const claim = { claim_id: "claim-1", auth_user_id: "auth-1", old_email: "lynda@example.test", new_email: "lynda@example.test", email_changed: false };
function rpcClient(overrides: Record<string, { data?: unknown; error?: { message: string } | null }> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = { rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return overrides[name] ?? (name === "begin_pending_invitation_edit" ? { data: claim, error: null } : name === "finish_pending_invitation_edit" ? { data: { invitation_id: "invite-1", email_changed: false, email: claim.new_email, name: "Lynda West" }, error: null } : { data: null, error: null });
  }) };
  mocks.client.mockResolvedValue(client);
  return { client, calls };
}

describe("pending invitation editing action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identity.mockResolvedValue({ roles: ["admin"] });
    mocks.block.mockResolvedValue(null);
  });

  it.each(["admin", "super_admin", "campus_lead"])("saves a name-only %s change without touching Auth or sending email", async (role) => {
    mocks.identity.mockResolvedValue({ roles: [role] });
    const { calls } = rpcClient();
    expect(await editPendingInvitation(form())).toEqual({ success: true, emailChanged: false, delivery: "unchanged" });
    expect(calls.map(({ name }) => name)).toEqual(["begin_pending_invitation_edit", "finish_pending_invitation_edit"]);
    expect(mocks.changeAuth).not.toHaveBeenCalled();
    expect(mocks.createAuth).not.toHaveBeenCalled();
    expect(mocks.sendExisting).not.toHaveBeenCalled();
  });

  it("rotates the linked Auth identity before publishing a corrected email and records Campus Lead delivery", async () => {
    mocks.identity.mockResolvedValue({ roles: ["campus_lead"] });
    const changedClaim = { ...claim, new_email: "lynda.corrected@example.test", email_changed: true };
    const { calls } = rpcClient({ begin_pending_invitation_edit: { data: changedClaim }, finish_pending_invitation_edit: { data: { invitation_id: "invite-1", email_changed: true, email: changedClaim.new_email, name: "Lynda West" } } });
    mocks.changeAuth.mockResolvedValue({ success: true, changed: true });
    mocks.sendExisting.mockResolvedValue({ success: true });
    expect(await editPendingInvitation(form(changedClaim.new_email))).toEqual({ success: true, emailChanged: true, delivery: "sent" });
    expect(mocks.changeAuth).toHaveBeenCalledWith("auth-1", claim.old_email, changedClaim.new_email);
    expect(mocks.sendExisting).toHaveBeenCalledWith(changedClaim.new_email);
    expect(calls.map(({ name }) => name)).toEqual(["begin_pending_invitation_edit", "finish_pending_invitation_edit", "record_campus_lead_invitation_delivery", "record_campus_lead_invitation_resend"]);
  });

  it("records a failed delivery while retaining the corrected pending invitation", async () => {
    const changedClaim = { ...claim, auth_user_id: null, new_email: "corrected@example.test", email_changed: true };
    const { calls } = rpcClient({ begin_pending_invitation_edit: { data: changedClaim }, finish_pending_invitation_edit: { data: { invitation_id: "invite-1", email_changed: true, email: changedClaim.new_email, name: "Lynda West" } } });
    mocks.createAuth.mockResolvedValue({ success: false, category: "provider_unavailable", authUserId: "new-auth" });
    expect(await editPendingInvitation(form(changedClaim.new_email))).toEqual({ success: true, emailChanged: true, delivery: "failed" });
    expect(calls.map(({ name }) => name)).toEqual(["begin_pending_invitation_edit", "finish_pending_invitation_edit", "record_invitation_auth_identity", "record_invitation_delivery"]);
    expect(calls.at(-1)?.args).toMatchObject({ succeeded: false, failure_category: "provider_unavailable" });
  });

  it("fails closed for cross-campus, protected, accepted, expired, and stale invitations rejected by the RPC", async () => {
    for (const message of ["Invitation is unavailable for editing", "Invitation details changed; reload before editing", "Invitation identity requires recovery"]) {
      const { calls } = rpcClient({ begin_pending_invitation_edit: { error: { message } } });
      expect(await editPendingInvitation(form())).toMatchObject({ error: expect.any(String) });
      expect(calls).toHaveLength(1);
      expect(mocks.changeAuth).not.toHaveBeenCalled();
    }
  });

  it("blocks View As before starting an edit and rejects invalid input", async () => {
    const { calls } = rpcClient();
    mocks.block.mockResolvedValue("View As is read-only");
    expect(await editPendingInvitation(form())).toEqual({ error: "View As is read-only" });
    expect(calls).toEqual([]);
    mocks.block.mockResolvedValue(null);
    expect(await editPendingInvitation(form("invalid"))).toMatchObject({ error: expect.any(String) });
    expect(calls).toEqual([]);
  });

  it("releases a claim when Auth changes were not made; keeps it locked when rotation failed after change", async () => {
    const changedClaim = { ...claim, new_email: "new@example.test", email_changed: true };
    const { calls } = rpcClient({ begin_pending_invitation_edit: { data: changedClaim } });
    mocks.changeAuth.mockResolvedValueOnce({ success: false, changed: false }).mockResolvedValueOnce({ success: false, changed: true });
    expect(await editPendingInvitation(form(changedClaim.new_email))).toMatchObject({ error: expect.any(String) });
    expect(calls.map(({ name }) => name)).toEqual(["begin_pending_invitation_edit", "cancel_pending_invitation_edit"]);
    calls.length = 0;
    expect(await editPendingInvitation(form(changedClaim.new_email))).toMatchObject({ error: expect.stringContaining("locked") });
    expect(calls.map(({ name }) => name)).toEqual(["begin_pending_invitation_edit"]);
  });

  it("rejects a duplicate target email before any Auth or provider call", async () => {
    const { calls } = rpcClient({ begin_pending_invitation_edit: { error: { message: "Email already belongs to an account or pending invitation" } } });
    expect(await editPendingInvitation(form("taken@example.test"))).toEqual({ error: "An active account or pending invitation already exists for this email." });
    expect(calls).toHaveLength(1);
    expect(mocks.changeAuth).not.toHaveBeenCalled();
  });

  it("treats a concurrent edit claim as a stale submission without invoking Auth", async () => {
    rpcClient({ begin_pending_invitation_edit: { error: { message: "duplicate key value violates unique constraint pending_invitation_edit_claims_pkey" } } });
    expect(await editPendingInvitation(form())).toEqual({ error: "This invitation is already being updated. Refresh and try again." });
    expect(mocks.changeAuth).not.toHaveBeenCalled();
  });
});
