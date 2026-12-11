import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cookieValue: "",
  actor: { actorSessionId: "session-a", identity: { id: "actor-a", accountStage: "active", roles: ["super_admin"] } },
  target: { id: "target-a", accountStage: "active", roles: ["counselor", "coach"], workspaces: ["counselor", "coach"] },
}));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: (fn: (...args: never[]) => unknown) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: state.cookieValue }) }) }));
vi.mock("./identity", () => ({ getActorIdentityContext: async () => state.actor, loadIdentity: async () => state.target }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: vi.fn() }));

import { createImpersonationCookieValue, getRequestIdentity } from "./request-identity";

describe("signed View As effective workspace validation", () => {
  beforeEach(() => {
    vi.stubEnv("VIEW_AS_SIGNING_SECRET", "test-only-view-as-secret-that-is-long-enough");
    state.cookieValue = createImpersonationCookieValue("11111111-1111-4111-8111-111111111111", "session-a", "22222222-2222-4222-8222-222222222222", "counselor");
    state.actor = { actorSessionId: "session-a", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    state.target = { id: "22222222-2222-4222-8222-222222222222", accountStage: "active", roles: ["counselor", "coach"], workspaces: ["counselor", "coach"] };
  });

  it("binds effective roles and workspaces to the signed selected Counselor workspace", async () => {
    await expect(getRequestIdentity()).resolves.toMatchObject({
      actorIdentity: { id: "11111111-1111-4111-8111-111111111111", roles: ["super_admin"] },
      effectiveIdentity: { id: "22222222-2222-4222-8222-222222222222", roles: ["counselor"], workspaces: ["counselor"] },
      isImpersonating: true,
    });
  });

  it("binds effective roles and workspaces to the signed selected Coach workspace", async () => {
    state.cookieValue = createImpersonationCookieValue("11111111-1111-4111-8111-111111111111", "session-a", "22222222-2222-4222-8222-222222222222", "coach");
    state.target = { id: "22222222-2222-4222-8222-222222222222", accountStage: "active", roles: ["coach"], workspaces: ["coach"] };
    await expect(getRequestIdentity()).resolves.toMatchObject({
      effectiveIdentity: { id: "22222222-2222-4222-8222-222222222222", roles: ["coach"], workspaces: ["coach"] },
      isImpersonating: true,
    });
  });

  it("binds effective roles and workspaces to the signed selected Campus Lead workspace", async () => {
    state.cookieValue = createImpersonationCookieValue("11111111-1111-4111-8111-111111111111", "session-a", "22222222-2222-4222-8222-222222222222", "campus_lead");
    state.target = { id: "22222222-2222-4222-8222-222222222222", accountStage: "active", roles: ["campus_lead", "coach"], workspaces: ["campus_lead", "coach"] };
    await expect(getRequestIdentity()).resolves.toMatchObject({
      effectiveIdentity: { id: "22222222-2222-4222-8222-222222222222", roles: ["campus_lead"], workspaces: ["campus_lead"] },
      isImpersonating: true,
    });
  });
});
