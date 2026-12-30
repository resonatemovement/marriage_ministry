import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc }) }));

import { endCurrentViewAsDatabaseSession } from "./view-as-session";

describe("View As database session termination", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("does not require the new end RPC when no database View As context exists", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });

    await expect(endCurrentViewAsDatabaseSession()).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("get_current_view_as_context");
  });

  it("ends an existing context only after confirming it exists", async () => {
    rpc
      .mockResolvedValueOnce({ data: { actorProfileId: "actor", subjectProfileId: "subject" }, error: null })
      .mockResolvedValueOnce({ data: { ok: true, ended: true }, error: null });

    await expect(endCurrentViewAsDatabaseSession()).resolves.toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(1, "get_current_view_as_context");
    expect(rpc).toHaveBeenNthCalledWith(2, "end_current_view_as_session");
  });

  it("fails closed when context lookup or termination fails", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST000" } });
    await expect(endCurrentViewAsDatabaseSession()).resolves.toBe(false);
    expect(rpc).toHaveBeenCalledOnce();

    rpc
      .mockResolvedValueOnce({ data: { actorProfileId: "actor", subjectProfileId: "subject" }, error: null })
      .mockResolvedValueOnce({ data: { ok: false }, error: null });
    await expect(endCurrentViewAsDatabaseSession()).resolves.toBe(false);
  });
});
