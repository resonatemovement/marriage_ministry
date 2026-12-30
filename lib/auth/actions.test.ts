import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  endSession: vi.fn(),
  clearCookie: vi.fn(),
  clearWorkspace: vi.fn(),
  authSignOut: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: vi.fn() }));
vi.mock("@/features/auth/view-as-session", () => ({ endCurrentViewAsDatabaseSession: mocks.endSession }));
vi.mock("./request-identity", () => ({ clearImpersonationCookie: mocks.clearCookie }));
vi.mock("./active-workspace", () => ({ clearActiveWorkspace: mocks.clearWorkspace, setActiveWorkspace: vi.fn() }));
vi.mock("./session", () => ({ requireDefaultWorkspace: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ auth: { signOut: mocks.authSignOut } }) }));
vi.mock("server-only", () => ({}));

import { signOut } from "./actions";

describe("View As logout lifecycle", () => {
  beforeEach(() => {
    mocks.endSession.mockReset().mockResolvedValue(true);
    mocks.clearCookie.mockReset().mockResolvedValue(undefined);
    mocks.clearWorkspace.mockReset().mockResolvedValue(undefined);
    mocks.authSignOut.mockReset().mockResolvedValue({ error: null });
    mocks.redirect.mockClear();
  });

  it("ends the current database View As session before clearing application state and signing out", async () => {
    await expect(signOut()).rejects.toThrow("redirect:/login");

    expect(mocks.endSession.mock.invocationCallOrder[0]).toBeLessThan(mocks.clearCookie.mock.invocationCallOrder[0]!);
    expect(mocks.clearCookie.mock.invocationCallOrder[0]).toBeLessThan(mocks.authSignOut.mock.invocationCallOrder[0]!);
    expect(mocks.clearWorkspace).toHaveBeenCalledOnce();
  });

  it("fails closed and keeps the application session intact when database termination fails", async () => {
    mocks.endSession.mockResolvedValue(false);

    await expect(signOut()).rejects.toThrow("Your View As session could not be ended.");

    expect(mocks.clearCookie).not.toHaveBeenCalled();
    expect(mocks.clearWorkspace).not.toHaveBeenCalled();
    expect(mocks.authSignOut).not.toHaveBeenCalled();
  });

  it("can log out a non-Super-Admin when no View As session exists", async () => {
    await expect(signOut()).rejects.toThrow("redirect:/login");

    expect(mocks.endSession).toHaveBeenCalledOnce();
    expect(mocks.authSignOut).toHaveBeenCalledOnce();
  });
});
