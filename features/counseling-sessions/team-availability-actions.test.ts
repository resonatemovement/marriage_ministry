import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), writeBlock: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: mocks.writeBlock }));

import { updateCounselingTeamAvailability } from "./team-availability-actions";

describe("Counselor availability action during View As", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.writeBlock.mockResolvedValue("Changes are disabled while viewing as another user.");
  });

  it("rejects direct calls before the database RPC", async () => {
    await expect(updateCounselingTeamAvailability("11111111-1111-4111-8111-111111111111", false))
      .resolves.toEqual({ error: "Changes are disabled while viewing as another user." });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
