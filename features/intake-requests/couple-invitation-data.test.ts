import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ from: mocks.from, rpc: mocks.rpc }) }));

import { getIntakeCoupleInvitationStatuses } from "./couple-invitation-data";

function query(result: { data: unknown; error: { message: string } | null }) {
  const current = {
    select: vi.fn(() => current),
    eq: vi.fn(() => current),
    order: vi.fn(() => current),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
  };
  return current;
}

const people = [
  { id: "person-a", personPosition: "requester" as const, firstName: "Avery", lastName: "Rivera", email: "avery@example.test", phone: "", city: "", resonateConnections: [] },
  { id: "person-b", personPosition: "partner" as const, firstName: "Jordan", lastName: "Rivera", email: "jordan@example.test", phone: "", city: "", resonateConnections: [] },
];
const detailRoute = readFileSync("app/intake-requests/[requestId]/page.tsx", "utf8");

describe("Intake Couple invitation status lookup", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads invitation statuses through the Campus Lead read path for Campus Lead-only access", () => {
    expect(detailRoute).toContain("const campusLeadOnly = !isAdmin && identity.roles.includes(\"campus_lead\")");
    expect(detailRoute).toContain("getIntakeCoupleInvitationStatuses(requestId, request.invitedGroupId, request.people, campusLeadOnly)");
  });

  it("keeps the Admin group-scoped read and maps every lifecycle status to saved partner records", async () => {
    const invitations = query({ data: [
      { id: "invite-b", email: "JORDAN@example.test", status: "accepted" },
      { id: "old-invite-a", email: "avery@example.test", status: "expired" },
      { id: "invite-a", email: "avery@example.test", status: "pending" },
      { id: "invite-c", email: "not-a-request-person@example.test", status: "revoked" },
    ], error: null });
    mocks.from.mockReturnValueOnce(invitations);

    await expect(getIntakeCoupleInvitationStatuses("request-a", "group-a", people)).resolves.toEqual([
      { personId: "person-a", invitationId: "invite-a", status: "pending" },
      { personId: "person-b", invitationId: "invite-b", status: "accepted" },
    ]);
    expect(mocks.from.mock.calls).toEqual([["invitations"]]);
    expect(invitations.eq).toHaveBeenCalledWith("group_id", "group-a");
  });

  it.each(["pending", "accepted", "expired", "revoked"] as const)("uses the scoped Campus Lead RPC for %s status", async (status) => {
    mocks.rpc.mockResolvedValue({ data: [
      { invitation_id: "invite-a", email: "avery@example.test", status },
      { invitation_id: "invite-b", email: "jordan@example.test", status },
    ], error: null });

    await expect(getIntakeCoupleInvitationStatuses("request-a", "group-a", people, true)).resolves.toEqual([
      { personId: "person-a", invitationId: "invite-a", status },
      { personId: "person-b", invitationId: "invite-b", status },
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith("get_campus_lead_intake_couple_invitation_statuses", { target_request_id: "request-a" });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("does not query invitations when the request has no invited group", async () => {
    await expect(getIntakeCoupleInvitationStatuses("request-a", "", people, true)).resolves.toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("fails closed when either scoped source fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "campus denied" } });
    await expect(getIntakeCoupleInvitationStatuses("request-a", "group-a", people, true)).resolves.toBeNull();

    mocks.from.mockReturnValueOnce(query({ data: null, error: { message: "denied" } }));
    await expect(getIntakeCoupleInvitationStatuses("request-a", "group-a", people)).resolves.toBeNull();
  });
});
