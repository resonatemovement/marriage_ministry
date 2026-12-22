import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rpc: vi.fn(), viewAs: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ requireDefaultWorkspace: vi.fn(async () => ({ identity: { id: "profile" } })) }));
vi.mock("@/features/auth/view-as-context", () => ({ viewAsWriteBlockMessage: vi.fn(async () => state.viewAs ? "View As is read-only." : null) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: state.rpc }) }));

import { dismissFirstLoginWelcome } from "./welcome-preferences-actions";

describe("first-login welcome dismissal action", () => {
  beforeEach(() => { vi.clearAllMocks(); state.viewAs = false; });
  it("persists dismissal through the authenticated per-profile RPC", async () => {
    state.rpc.mockResolvedValue({ data: true, error: null });
    await expect(dismissFirstLoginWelcome()).resolves.toEqual({ success: true });
    expect(state.rpc).toHaveBeenCalledWith("dismiss_first_login_welcome");
  });
  it("does not mutate preferences in View As", async () => {
    state.viewAs = true;
    await expect(dismissFirstLoginWelcome()).resolves.toEqual({ error: "Welcome preferences cannot be changed in View As." });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
