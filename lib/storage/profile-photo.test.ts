import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createSignedUrl: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ storage: { from: () => ({ createSignedUrl: mocks.createSignedUrl }) } }),
}));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: () => ({ url: "https://dev.example.test" }) }));

describe("profile photo signed URL cache busting", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-server-secret");
    mocks.createSignedUrl.mockReset().mockResolvedValue({ data: { signedUrl: "https://dev.example.test/storage/v1/object/sign/profile-photos/avatar.avif?token=signed" } });
  });

  it("preserves the signed URL and returns a fresh cache key on every render", async () => {
    const { getProfilePhotoUrl } = await import("./profile-photo");
    const first = new URL((await getProfilePhotoUrl("profiles/p/avatar.avif"))!);
    const second = new URL((await getProfilePhotoUrl("profiles/p/avatar.avif"))!);

    expect(first.searchParams.get("token")).toBe("signed");
    expect(first.searchParams.get("v")).toBeTruthy();
    expect(second.searchParams.get("v")).not.toBe(first.searchParams.get("v"));
  });
});
