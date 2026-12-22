import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  restore: vi.fn(),
  broadcast: vi.fn(),
  requireOneOfWorkspaces: vi.fn(),
  rpc: vi.fn(),
  store: vi.fn(),
  viewAsWriteBlockMessage: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces: mocks.requireOneOfWorkspaces }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("@/features/people/profile-photo-invalidation", () => ({ broadcastProfilePhotoInvalidation: mocks.broadcast }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("./profile-photo-server", () => ({
  isProfilePhotoUpload: (value: unknown) => value instanceof File,
  restoreProfilePhoto: mocks.restore,
  storeProfilePhoto: mocks.store,
}));

const profileId = "11111111-1111-1111-1111-111111111111";
const photoPath = `profiles/${profileId}/avatar.avif`;

function formWithPhoto() {
  const form = new FormData();
  form.set("profileId", profileId);
  form.set("firstName", " Avery ");
  form.set("lastName", " Rivera ");
  form.set("phone", "+1 (415) 555-0101");
  form.set("campusId", "campus-id");
  form.set("photo", new File(["image"], "profile.jpg", { type: "image/jpeg" }));
  return form;
}

describe("Admin onboarding recovery", () => {
  it("blocks manual reminders during View As before contacting the database", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("Changes are disabled while viewing as another user.");
    const { requestManualOnboardingReminder } = await import("./management");
    await expect(requestManualOnboardingReminder(profileId)).resolves.toEqual({ error: "Changes are disabled while viewing as another user." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("queues manual reminders through the authorized database RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: "delivery-id", error: null });
    const { requestManualOnboardingReminder } = await import("./management");
    await expect(requestManualOnboardingReminder(profileId)).resolves.toMatchObject({ outcome: "pending" });
    expect(mocks.rpc).toHaveBeenCalledWith("request_manual_onboarding_reminder", { target_profile_id: profileId });
  });
  beforeEach(() => {
    mocks.restore.mockReset();
    mocks.broadcast.mockReset().mockResolvedValue(undefined);
    mocks.requireOneOfWorkspaces.mockReset().mockResolvedValue(undefined);
    mocks.rpc.mockReset();
    mocks.store.mockReset().mockResolvedValue({ success: true, path: photoPath, replacedExisting: false, previousPhoto: null });
    mocks.viewAsWriteBlockMessage.mockReset().mockResolvedValue(null);
  });

  it("saves recovery fields and persists a selected photo through the existing RPC contract", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).resolves.toEqual({ success: true });
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "admin_assert_incomplete_profile", { target_profile_id: profileId });
    expect(mocks.store).toHaveBeenCalledWith(profileId, expect.any(File));
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "admin_update_incomplete_profile", {
      target_profile_id: profileId,
      target_first_name: "Avery",
      target_last_name: "Rivera",
      target_phone: "+14155550101",
      target_campus_id: "campus-id",
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(3, "admin_set_profile_photo", { target_profile_id: profileId });
    expect(mocks.broadcast).toHaveBeenCalledWith(profileId);
  });

  it("does not upload when authorization fails", async () => {
    mocks.requireOneOfWorkspaces.mockRejectedValue(new Error("Not authorized"));
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).rejects.toThrow("Not authorized");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.store).not.toHaveBeenCalled();
  });

  it("denies recovery writes while View As is active", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("Changes are disabled while viewing as another user.");
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).resolves.toEqual({
      error: "Changes are disabled while viewing as another user.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.store).not.toHaveBeenCalled();
  });

  it("cleans up a newly created photo if saving recovery fields fails", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "Profile changed" } });
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).resolves.toEqual({ error: "Profile changed" });
    expect(mocks.restore).toHaveBeenCalledWith(photoPath, null);
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });

  it("preserves an existing photo when the recovery update fails", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "Profile changed" } });
    const previousPhoto = Buffer.from("previous avif");
    mocks.store.mockResolvedValue({ success: true, path: photoPath, replacedExisting: true, previousPhoto });
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).resolves.toEqual({ error: "Profile changed" });
    expect(mocks.restore).toHaveBeenCalledWith(photoPath, previousPhoto);
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });

  it("preserves an existing photo when photo persistence fails", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "Photo could not be saved" } });
    const previousPhoto = Buffer.from("previous avif");
    mocks.store.mockResolvedValue({ success: true, path: photoPath, replacedExisting: true, previousPhoto });
    const { recoverIncompleteProfile } = await import("./management");

    await expect(recoverIncompleteProfile(formWithPhoto())).resolves.toEqual({ error: "Photo could not be saved" });
    expect(mocks.restore).toHaveBeenCalledWith(photoPath, previousPhoto);
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });
});
