import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ from: mocks.from }) }));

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

describe("Intake Couple invitation status lookup", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads invitations only for the authorized request's group and maps statuses to saved partner records", async () => {
    const request = query({ data: { invited_group_id: "group-a" }, error: null });
    const invitations = query({ data: [
      { id: "invite-b", email: "JORDAN@example.test", status: "accepted" },
      { id: "invite-a", email: "avery@example.test", status: "pending" },
    ], error: null });
    mocks.from.mockReturnValueOnce(request).mockReturnValueOnce(invitations);

    await expect(getIntakeCoupleInvitationStatuses("request-a", people)).resolves.toEqual([
      { personId: "person-a", invitationId: "invite-a", status: "pending" },
      { personId: "person-b", invitationId: "invite-b", status: "accepted" },
    ]);
    expect(mocks.from.mock.calls).toEqual([["intake_requests"], ["invitations"]]);
    expect(invitations.eq).toHaveBeenCalledWith("group_id", "group-a");
  });

  it("does not query invitations when the request has no invited group", async () => {
    mocks.from.mockReturnValueOnce(query({ data: { invited_group_id: null }, error: null }));

    await expect(getIntakeCoupleInvitationStatuses("request-a", people)).resolves.toEqual([]);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("fails closed when request access or invitation status lookup fails", async () => {
    mocks.from.mockReturnValueOnce(query({ data: null, error: { message: "denied" } }));
    await expect(getIntakeCoupleInvitationStatuses("request-a", people)).resolves.toBeNull();

    mocks.from.mockReturnValueOnce(query({ data: { invited_group_id: "group-a" }, error: null })).mockReturnValueOnce(query({ data: null, error: { message: "denied" } }));
    await expect(getIntakeCoupleInvitationStatuses("request-a", people)).resolves.toBeNull();
  });
});
