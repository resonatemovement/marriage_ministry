import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ identity: vi.fn(), block: vi.fn(), client: vi.fn(), revalidate: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mock.revalidate }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mock.identity }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mock.block }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mock.client }));

import { reorderTeamMembers } from "./reorder-team-members";
import { updateManagedMemberDetails } from "./update-managed-member-details";

function form(values: Record<string, string>) { const data = new FormData(); Object.entries(values).forEach(([key, value]) => data.set(key, value)); return data; }
const order = () => form({ groupId: "team-1", expectedFirst: "steve", expectedSecond: "peggy", first: "peggy", second: "steve" });
const details = () => form({ groupId: "team-1", profileId: "steve", expectedFirstName: "Steve", expectedLastName: "Rogers", expectedPhone: "", expectedGender: "", expectedEmail: "steve@example.test", firstName: "Steven", lastName: "Rogers", phone: "", gender: "" });

describe("managed member actions", () => {
  beforeEach(() => { vi.clearAllMocks(); mock.block.mockResolvedValue(null); mock.rpc.mockResolvedValue({ data: true, error: null }); mock.client.mockResolvedValue({ rpc: mock.rpc }); });
  it.each(["admin", "campus_lead"])("submits %s reorder through the authorized RPC and audits server side", async (role) => {
    mock.identity.mockResolvedValue({ roles: [role] });
    expect(await reorderTeamMembers(order())).toEqual({ success: true });
    expect(mock.rpc).toHaveBeenCalledWith("reorder_staff_team_members", { target_group_id: "team-1", expected_member_keys: ["steve", "peggy"], ordered_member_keys: ["peggy", "steve"] });
  });
  it("blocks unchanged, forged, and View As reorders before the RPC", async () => {
    const unchanged = order(); unchanged.set("first", "steve"); unchanged.set("second", "peggy");
    expect(await reorderTeamMembers(unchanged)).toMatchObject({ error: expect.any(String) });
    const forged = order(); forged.set("second", "outsider");
    expect(await reorderTeamMembers(forged)).toMatchObject({ error: expect.any(String) });
    mock.block.mockResolvedValue("View As is read-only");
    expect(await reorderTeamMembers(order())).toEqual({ error: "View As is read-only" });
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("submits stale-checked registered fields while retaining immutable email", async () => {
    expect(await updateManagedMemberDetails(details())).toEqual({ success: true });
    expect(mock.rpc).toHaveBeenCalledWith("update_managed_member_details", expect.objectContaining({ expected_email: "steve@example.test", next_first_name: "Steven", next_phone: "" }));
    expect(mock.rpc.mock.calls[0]?.[1]).not.toHaveProperty("next_email");
  });
  it("reports server authorization and stale record rejection without mutating locally", async () => {
    mock.rpc.mockResolvedValueOnce({ data: null, error: { message: "Not authorized" } }).mockResolvedValueOnce({ data: null, error: { message: "Member details changed since this form opened" } });
    expect(await updateManagedMemberDetails(details())).toMatchObject({ error: expect.any(String) });
    expect(await updateManagedMemberDetails(details())).toEqual({ error: "Member details changed since you opened this form. Refresh and try again." });
    expect(mock.revalidate).not.toHaveBeenCalled();
  });
});
