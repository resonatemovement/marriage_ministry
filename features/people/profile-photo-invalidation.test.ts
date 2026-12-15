import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  httpSend: vi.fn(),
  removeChannel: vi.fn(),
  channels: [] as { topic: string; options: unknown }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleSupabaseClient: () => ({
    from(table: string) {
      if (table === "profiles") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { campus_id: "campus-profile" }, error: null }) }) }) };
      if (table === "group_members") return { select: () => ({ eq: async () => ({ data: [{ group_id: "team-1" }, { group_id: "team-1" }, { group_id: "couple-1" }], error: null }) }) };
      return { select: () => ({ in: async () => ({ data: [
        { id: "team-1", group_type: "coach_team", campus_id: "campus-team" },
        { id: "couple-1", group_type: "couple", campus_id: "campus-couple" },
      ], error: null }) }) };
    },
    channel(topic: string, options: unknown) {
      mocks.channels.push({ topic, options });
      return { httpSend: mocks.httpSend };
    },
    removeChannel: mocks.removeChannel,
  }),
}));

describe("post-save profile photo Realtime invalidation", () => {
  beforeEach(() => {
    mocks.channels = [];
    mocks.httpSend.mockReset().mockResolvedValue({ success: true });
    mocks.removeChannel.mockReset().mockResolvedValue("ok");
  });

  it("sends minimal private invalidations after persistence to relevant People & Teams scopes", async () => {
    const { broadcastProfilePhotoInvalidation } = await import("./profile-photo-invalidation");
    await broadcastProfilePhotoInvalidation("profile-1");

    expect(mocks.channels.map(({ topic }) => topic)).toEqual([
      "people:admin",
      "people:team:team-1",
      "people:campus:campus-profile",
      "people:campus:campus-team",
      "people:campus:campus-couple",
    ]);
    expect(mocks.channels.every(({ options }) => JSON.stringify(options) === JSON.stringify({ config: { private: true } }))).toBe(true);
    expect(mocks.httpSend).toHaveBeenCalledTimes(5);
    expect(mocks.httpSend).toHaveBeenCalledWith("people_teams_invalidated", { changed: true });
    expect(mocks.removeChannel).toHaveBeenCalledTimes(5);
  });
});
