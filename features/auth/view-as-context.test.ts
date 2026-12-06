import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ rpc: mocks.rpc, auth: { getSession: mocks.getSession } })),
}));
vi.mock("server-only", () => ({}));

import { assertViewAsPrivilegedResourceReadAllowed, assertViewAsWritesAllowed, getTrustedViewAsContext, viewAsWriteBlockMessage } from "./view-as-context";

describe("trusted View as User request context", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: "actor-id" } } }, error: null });
    vi.stubEnv("VIEW_AS_REQUEST_GUARD_ENABLED", "true");
  });

  it("accepts only the database-verified subject, workspace, read-only flag, and expiry", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        actorProfileId: "actor-id",
        subjectProfileId: "subject-id",
        workspace: "counselor",
        readOnly: true,
        expiresAt: "2026-12-05T20:20:00Z",
      },
      error: null,
    });

    await expect(getTrustedViewAsContext()).resolves.toEqual({
      actorProfileId: "actor-id",
      subjectProfileId: "subject-id",
      workspace: "counselor",
      readOnly: true,
      expiresAt: "2026-12-05T20:20:00Z",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("get_current_view_as_context");
  });

  it("returns null only when the database says there is no active context", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(getTrustedViewAsContext()).resolves.toBeNull();
  });

  it("denies existing privileged resource reads in an active View As context and permits normal mode", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { actorProfileId: "actor-id", subjectProfileId: "subject-id", workspace: "couple", readOnly: true, expiresAt: "2026-12-06T21:00:00Z" }, error: null });
    await expect(assertViewAsPrivilegedResourceReadAllowed()).rejects.toThrow("Not authorized");

    vi.stubEnv("VIEW_AS_REQUEST_GUARD_ENABLED", "false");
    await expect(assertViewAsPrivilegedResourceReadAllowed()).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("fails closed on malformed or unavailable context data", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { subjectProfileId: "forged", workspace: "admin" }, error: null });
    await expect(getTrustedViewAsContext()).rejects.toThrow("could not be verified");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "missing function" } });
    await expect(getTrustedViewAsContext()).rejects.toThrow("could not be verified");
  });

  it("permits a verified normal-mode mutation preflight", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(assertViewAsWritesAllowed()).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith("assert_view_as_writes_allowed");
  });

  it("preserves ordinary authenticated writes while Stage 3C activation is disabled", async () => {
    vi.stubEnv("VIEW_AS_REQUEST_GUARD_ENABLED", "false");
    await expect(assertViewAsWritesAllowed()).resolves.toBeUndefined();
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not require the authenticated-only View As RPC for an anonymous token flow", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(assertViewAsWritesAllowed()).resolves.toBeUndefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("denies active View As writes and fails closed if the guard is unavailable", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "Application changes are disabled while viewing as another user." } });
    await expect(assertViewAsWritesAllowed()).rejects.toThrow("Changes are disabled while viewing as another user.");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "permission denied for function" } });
    await expect(assertViewAsWritesAllowed()).rejects.toThrow("could not verify whether changes are allowed");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "missing function" } });
    await expect(assertViewAsWritesAllowed()).rejects.toThrow("could not verify whether changes are allowed");
  });

  it("returns safe action feedback for active or unverifiable View As state", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "Application changes are disabled while viewing as another user." } });
    await expect(viewAsWriteBlockMessage()).resolves.toBe("Changes are disabled while viewing as another user.");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "private database detail" } });
    await expect(viewAsWriteBlockMessage()).resolves.toBe("We could not verify whether changes are allowed. Please try again.");
  });
});
