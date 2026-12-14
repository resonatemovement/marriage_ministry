import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requireWorkspace: vi.fn(),
  writeBlock: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireWorkspace: mocks.requireWorkspace }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.writeBlock }));
vi.mock("./invitation-delivery", () => ({ deleteAuthIdentity: vi.fn() }));

const teamId = "11111111-1111-4111-8111-111111111111";
function formData(id = teamId) {
  const form = new FormData();
  form.set("groupId", id);
  return form;
}

describe("retireCounselorTeam Server Action", () => {
  beforeEach(() => {
    mocks.revalidatePath.mockReset();
    mocks.requireWorkspace.mockReset().mockResolvedValue({ roles: ["admin", "super_admin"] });
    mocks.writeBlock.mockReset().mockResolvedValue(null);
    mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null });
  });

  it("allows an authorized Super Admin through the confirmation action and calls only the retirement RPC", async () => {
    const { retireCounselorTeam } = await import("./person-lifecycle-actions");

    await expect(retireCounselorTeam(formData())).resolves.toEqual({ success: true });
    expect(mocks.requireWorkspace).toHaveBeenCalledWith("admin", "/people");
    expect(mocks.rpc).toHaveBeenCalledWith("retire_counselor_team", { target_group_id: teamId });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/people");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/people/${teamId}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workspace");
  });

  it("denies an Admin without the Super Admin role before calling the database", async () => {
    mocks.requireWorkspace.mockResolvedValue({ roles: ["admin"] });
    const { retireCounselorTeam } = await import("./person-lifecycle-actions");

    await expect(retireCounselorTeam(formData())).resolves.toEqual({ error: "Only a Super Admin may retire a Counselor team." });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("honors the existing impersonation write block before the RPC", async () => {
    mocks.writeBlock.mockResolvedValue("Writes are unavailable while viewing as another user.");
    const { retireCounselorTeam } = await import("./person-lifecycle-actions");

    await expect(retireCounselorTeam(formData())).resolves.toEqual({ error: "Writes are unavailable while viewing as another user." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns database eligibility blockers without reporting success or revalidating", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Team has pending notification workflows" } });
    const { retireCounselorTeam } = await import("./person-lifecycle-actions");

    await expect(retireCounselorTeam(formData())).resolves.toEqual({ error: "Team has pending notification workflows" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a missing team ID before calling the database", async () => {
    const { retireCounselorTeam } = await import("./person-lifecycle-actions");

    await expect(retireCounselorTeam(formData(""))).resolves.toEqual({ error: "Choose a Counselor team." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
