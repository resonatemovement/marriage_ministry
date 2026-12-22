import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOneOfWorkspaces: vi.fn(),
  requireWorkspace: vi.fn(),
  viewAsWriteBlockMessage: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  createAuthIdentityAndSendActivation: vi.fn(),
  sendActivationForExistingAuthIdentity: vi.fn(),
  authIdentityMatchesInvitation: vi.fn(),
  deleteAuthIdentity: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireOneOfWorkspaces, requireWorkspace: mocks.requireWorkspace }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createServerSupabaseClient }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("./invitation-delivery", () => ({
  authIdentityMatchesInvitation: mocks.authIdentityMatchesInvitation,
  createAuthIdentityAndSendActivation: mocks.createAuthIdentityAndSendActivation,
  deleteAuthIdentity: mocks.deleteAuthIdentity,
  sendActivationForExistingAuthIdentity: mocks.sendActivationForExistingAuthIdentity,
}));

import { resendPeopleInvitation } from "./invitation-actions";

const invitation = (role: "couple" | "coach" | "counselor") => ({
  id: `invite-${role}`, email: `${role}@example.test`, first_name: "Jordan", last_name: "Lee", status: "pending",
  group_id: `group-${role}`, campus_id: "campus-a", intended_role: role, auth_user_id: null,
});

describe("Campus Lead pending invitation resend authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["campus_lead"], workspaces: ["campus_lead"] });
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "get_campus_lead_invitation_for_resend") return { data: [invitation("couple")], error: null };
      return { error: null };
    });
    mocks.createServerSupabaseClient.mockResolvedValue({ rpc: mocks.rpc });
    mocks.createAuthIdentityAndSendActivation.mockResolvedValue({ success: true, authUserId: "auth-user" });
  });

  it.each(["couple", "coach", "counselor"] as const)("recovers a pending zero-attempt %s invite through scoped activation delivery and audit RPCs", async (role) => {
    mocks.rpc.mockImplementation(async (name: string) => name === "get_campus_lead_invitation_for_resend"
      ? { data: [invitation(role)], error: null }
      : { error: null });

    await expect(resendPeopleInvitation(`invite-${role}`)).resolves.toEqual({ success: true, name: "Jordan Lee" });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "get_campus_lead_invitation_for_resend",
      "record_campus_lead_invitation_auth_identity",
      "record_campus_lead_invitation_delivery",
      "record_campus_lead_invitation_resend",
    ]);
    expect(mocks.createAuthIdentityAndSendActivation).toHaveBeenCalledWith(`${role}@example.test`);
    expect(mocks.deleteAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalledWith("create_invitations", expect.anything());
  });

  it.each(["accepted", "expired", "revoked"] as const)("does not resend a %s invitation", async (status) => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ ...invitation("couple"), status }], error: null });

    await expect(resendPeopleInvitation("invite-couple")).resolves.toMatchObject({ error: expect.any(String) });
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.sendActivationForExistingAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("fails closed for a cross-campus or otherwise unauthorized invitation before delivery", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Not authorized" } });
    await expect(resendPeopleInvitation("foreign-invite")).resolves.toMatchObject({ error: expect.any(String) });
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("blocks View As writes before reading or delivering an invitation", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("Changes are disabled while viewing as another user.");
    await expect(resendPeopleInvitation("invite-couple")).resolves.toMatchObject({ error: expect.stringContaining("disabled") });
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
  });

  it("does not resend a pending invitation whose target role is outside the approved set", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ ...invitation("coach"), intended_role: "admin" }], error: null });
    await expect(resendPeopleInvitation("admin-invite")).resolves.toMatchObject({ error: expect.stringContaining("not eligible") });
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
  });

  it("resends to an already linked invited identity without creating or deleting an account", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ ...invitation("coach"), auth_user_id: "existing-auth-user" }], error: null });
    mocks.authIdentityMatchesInvitation.mockResolvedValue(true);
    mocks.sendActivationForExistingAuthIdentity.mockResolvedValue({ success: true });

    await expect(resendPeopleInvitation("invite-coach")).resolves.toMatchObject({ success: true });
    expect(mocks.sendActivationForExistingAuthIdentity).toHaveBeenCalledWith("coach@example.test");
    expect(mocks.createAuthIdentityAndSendActivation).not.toHaveBeenCalled();
    expect(mocks.deleteAuthIdentity).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "get_campus_lead_invitation_for_resend",
      "record_campus_lead_invitation_auth_identity",
      "record_campus_lead_invitation_delivery",
      "record_campus_lead_invitation_resend",
    ]);
  });

  it("keeps the existing Admin resend and delivery RPC flow", async () => {
    mocks.requireOneOfWorkspaces.mockResolvedValue({ roles: ["admin"], workspaces: ["admin"] });
    const adminInvitation = invitation("couple");
    const from = (name: string) => ({
      select: () => ({
        eq: () => name === "invitations"
          ? { maybeSingle: async () => ({ data: adminInvitation, error: null }) }
          : name === "profiles"
            ? { maybeSingle: async () => ({ data: null, error: null }) }
            : name === "group_members"
              ? { is: async () => ({ data: [], error: null }) }
              : Promise.resolve({ data: [], error: null }),
      }),
    });
    mocks.createServerSupabaseClient.mockResolvedValue({ rpc: mocks.rpc, from });

    await expect(resendPeopleInvitation(adminInvitation.id)).resolves.toMatchObject({ success: true, name: "Jordan Lee" });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "record_invitation_auth_identity",
      "record_invitation_delivery",
      "record_invitation_resend",
    ]);
    expect(mocks.rpc).not.toHaveBeenCalledWith("get_campus_lead_invitation_for_resend", expect.anything());
  });
});
