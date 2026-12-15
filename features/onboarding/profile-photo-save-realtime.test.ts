import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ events: [] as string[], rpc: vi.fn(), broadcast: vi.fn(), removeNewPhoto: vi.fn(), replacedExisting: true, currentProfile: { status: "active", photo_path: "profiles/profile-1/avatar.avif" } as { status: string; photo_path: string | null } }));

vi.mock("server-only", () => ({}));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: vi.fn(async () => null) }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "profile-1" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...mocks.currentProfile, first_name: "Avery", last_name: "Rivera", email: "avery@example.test", phone: "+14155550101" }, error: null }) }) }) }),
    rpc: async (...args: unknown[]) => { mocks.events.push("profile persisted"); return mocks.rpc(...args); },
  }),
}));
vi.mock("./profile-photo-server", () => ({
  isProfilePhotoUpload: () => true,
  storeProfilePhoto: async () => { mocks.events.push("photo stored"); return { success: true, replacedExisting: mocks.replacedExisting, path: "profiles/profile-1/avatar.avif" }; },
  removeNewProfilePhoto: mocks.removeNewPhoto,
}));
vi.mock("@/features/people/profile-photo-invalidation", () => ({
  broadcastProfilePhotoInvalidation: async () => { mocks.events.push("realtime sent"); return mocks.broadcast(); },
}));

describe("saved profile photo Realtime ordering", () => {
  beforeEach(() => {
    mocks.events = [];
    mocks.currentProfile = { status: "active", photo_path: "profiles/profile-1/avatar.avif" };
    mocks.replacedExisting = true;
    mocks.rpc.mockReset().mockResolvedValue({ error: null });
    mocks.broadcast.mockReset().mockResolvedValue(undefined);
    mocks.removeNewPhoto.mockReset().mockResolvedValue(undefined);
  });

  it("broadcasts only after storage and profile persistence succeed", async () => {
    const { uploadOwnProfilePhoto } = await import("./actions");
    const form = new FormData();
    form.set("photo", new File(["image"], "profile.png", { type: "image/png" }));

    await expect(uploadOwnProfilePhoto(form)).resolves.toEqual({ success: true });
    expect(mocks.events).toEqual(["profile persisted", "photo stored", "realtime sent"]);
  });

  it("does not broadcast when profile persistence fails", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "profile update failed" } });
    const { uploadOwnProfilePhoto } = await import("./actions");
    const form = new FormData();
    form.set("photo", new File(["image"], "profile.png", { type: "image/png" }));

    await expect(uploadOwnProfilePhoto(form)).resolves.toMatchObject({ success: false });
    expect(mocks.events).toEqual(["profile persisted"]);
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });

  it("cleans up a newly staged AVIF when the profile persistence step fails", async () => {
    mocks.currentProfile = { status: "onboarding", photo_path: null };
    mocks.replacedExisting = false;
    mocks.rpc.mockResolvedValue({ error: { message: "profile update failed" } });
    const { uploadOwnProfilePhoto } = await import("./actions");
    const form = new FormData();
    form.set("photo", new File(["image"], "profile.png", { type: "image/png" }));

    await expect(uploadOwnProfilePhoto(form)).resolves.toMatchObject({ success: false });
    expect(mocks.events).toEqual(["photo stored", "profile persisted"]);
    expect(mocks.removeNewPhoto).toHaveBeenCalledWith("profiles/profile-1/avatar.avif");
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });
});
