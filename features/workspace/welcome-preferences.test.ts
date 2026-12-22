import { describe, expect, it, vi } from "vitest";
import { hasDismissedWelcome } from "./welcome-preferences";

describe("persistent welcome preference", () => {
  it("reads dismissal from the profile keyed preferences row", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { welcome_dismissed_at: "2026-12-18T00:00:00Z" }, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const client = { from: vi.fn(() => ({ select })) } as never;
    await expect(hasDismissedWelcome(client, "profile-1")).resolves.toBe(true);
    expect((client as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledWith("user_experience_preferences");
    expect(select).toHaveBeenCalledWith("welcome_dismissed_at");
    expect(eq).toHaveBeenCalledWith("profile_id", "profile-1");
  });
  it("fails closed when preference retrieval fails", async () => {
    const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "offline" } }) }) }) }) } as never;
    await expect(hasDismissedWelcome(client, "profile-1")).rejects.toThrow("Welcome preference is unavailable");
  });
});
