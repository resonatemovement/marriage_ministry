import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: null as null | { id: string; accountStage: string; roles: string[] },
  from: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ getAuthenticatedIdentity: vi.fn(async () => mocks.identity) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ from: mocks.from })) }));

import { searchViewAsUsers } from "./view-as-user-actions";

describe("Stage 2 View as User target search", () => {
  beforeEach(() => {
    mocks.identity = null;
    mocks.from.mockReset();
  });

  it("rejects unauthenticated and non-Super-Admin calls before querying profiles", async () => {
    expect(await searchViewAsUsers("Jordan")).toEqual({ status: "unauthorized" });
    mocks.identity = { id: "admin", accountStage: "active", roles: ["admin"] };
    expect(await searchViewAsUsers("Jordan")).toEqual({ status: "unauthorized" });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("requires an active Super Admin identity and returns only active eligible targets and minimal fields", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    const profileRows = [
      { id: "actor", first_name: "Actual", last_name: "Actor", email: "actor@example.test", status: "active" },
      { id: "couple", first_name: "Jordan", last_name: "Lee", email: "jordan@example.test", status: "active" },
      { id: "multi", first_name: "Casey", last_name: "Lane", email: "casey@example.test", status: "active" },
      { id: "admin", first_name: "Alex", last_name: "Admin", email: "alex@example.test", status: "active" },
      { id: "mixed-admin", first_name: "Morgan", last_name: "Admin", email: "mixed@example.test", status: "active" },
      { id: "inactive", first_name: "Inactive", last_name: "User", email: "inactive@example.test", status: "active" },
    ];
    const roleRows = [
      { profile_id: "actor", role: "super_admin" },
      { profile_id: "couple", role: "couple" },
      { profile_id: "multi", role: "coach" },
      { profile_id: "multi", role: "counselor" },
      { profile_id: "admin", role: "admin" },
      { profile_id: "admin", role: "super_admin" },
      { profile_id: "mixed-admin", role: "couple" },
      { profile_id: "mixed-admin", role: "admin" },
    ];
    const selectCalls: string[] = [];
    mocks.from.mockImplementation((table: string) => ({
      select: (selection: string) => {
        selectCalls.push(`${table}:${selection}`);
        const filters: { status?: string; profileIds?: string[] } = {};
        const query = {
          eq: (_column: string, value: string) => { filters.status = value; return query; },
          ilike: () => query,
          in: (_column: string, values: string[]) => { filters.profileIds = values; return query; },
          limit: async () => ({ data: profileRows.filter((row) => row.status === filters.status), error: null }),
          then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: roleRows.filter((row) => filters.profileIds?.includes(row.profile_id)), error: null }).then(resolve),
        };
        return query;
      },
    }));

    const result = await searchViewAsUsers("jordan");

    expect(result).toEqual({
      status: "ok",
      users: [
        { id: "multi", displayName: "Casey Lane", email: "casey@example.test", workspaces: [{ role: "counselor", label: "Counselor" }, { role: "coach", label: "Coach" }] },
        { id: "couple", displayName: "Jordan Lee", email: "jordan@example.test", workspaces: [{ role: "couple", label: "Couple" }] },
      ],
    });
    expect(selectCalls).toContain("profiles:id,first_name,last_name,email,status");
    expect(selectCalls).toContain("profile_roles:profile_id,role");
    expect(mocks.from).toHaveBeenCalledTimes(4);
  });

  it("does not query on too-short or too-long search strings", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    expect(await searchViewAsUsers("x")).toEqual({ status: "ok", users: [] });
    expect(await searchViewAsUsers("x".repeat(101))).toEqual({ status: "ok", users: [] });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
