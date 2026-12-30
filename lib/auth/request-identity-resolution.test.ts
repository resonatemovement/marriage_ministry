import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cookieValue: "",
  actor: { actorSessionId: "session-a", identity: { id: "actor-a", accountStage: "active", roles: ["super_admin"] } },
  target: { id: "target-a", accountStage: "active", roles: ["counselor", "coach"], workspaces: ["counselor", "coach"] },
  context: { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "counselor", readOnly: true } as Record<string, unknown> | null,
  contextError: null as unknown,
}));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: (fn: (...args: never[]) => unknown) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: state.cookieValue }) }) }));
vi.mock("./identity", () => ({ getActorIdentityContext: async () => state.actor, loadIdentity: async () => state.target }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: async () => ({ data: state.context, error: state.contextError }) }) }));

import { createImpersonationCookieValue, getRequestIdentity } from "./request-identity";

describe("signed View As effective workspace validation", () => {
  beforeEach(() => {
    vi.stubEnv("VIEW_AS_SIGNING_SECRET", "test-only-view-as-secret-that-is-long-enough");
    state.cookieValue = createImpersonationCookieValue("11111111-1111-4111-8111-111111111111", "session-a", "22222222-2222-4222-8222-222222222222", "counselor");
    state.actor = { actorSessionId: "session-a", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    state.target = { id: "22222222-2222-4222-8222-222222222222", accountStage: "active", roles: ["counselor", "coach"], workspaces: ["counselor", "coach"] };
    state.context = { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "counselor", readOnly: true };
    state.contextError = null;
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
    state.context = { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "coach", readOnly: true };
    await expect(getRequestIdentity()).resolves.toMatchObject({
      effectiveIdentity: { id: "22222222-2222-4222-8222-222222222222", roles: ["coach"], workspaces: ["coach"] },
      isImpersonating: true,
    });
  });

  it("binds effective roles and workspaces to the signed selected Campus Lead workspace", async () => {
    state.cookieValue = createImpersonationCookieValue("11111111-1111-4111-8111-111111111111", "session-a", "22222222-2222-4222-8222-222222222222", "campus_lead");
    state.target = { id: "22222222-2222-4222-8222-222222222222", accountStage: "active", roles: ["campus_lead", "coach"], workspaces: ["campus_lead", "coach"] };
    state.context = { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "campus_lead", readOnly: true };
    await expect(getRequestIdentity()).resolves.toMatchObject({
      effectiveIdentity: { id: "22222222-2222-4222-8222-222222222222", roles: ["campus_lead"], workspaces: ["campus_lead"] },
      isImpersonating: true,
    });
  });

  it.each([
    ["missing", null],
    ["wrong actor", { actorProfileId: "33333333-3333-4333-8333-333333333333", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "counselor", readOnly: true }],
    ["wrong subject", { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "44444444-4444-4444-8444-444444444444", workspace: "counselor", readOnly: true }],
    ["wrong workspace", { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "coach", readOnly: true }],
    ["not read-only", { actorProfileId: "11111111-1111-4111-8111-111111111111", subjectProfileId: "22222222-2222-4222-8222-222222222222", workspace: "counselor", readOnly: false }],
  ])("fails closed for %s database session context", async (_label, context) => {
    state.context = context as Record<string, unknown> | null;

    await expect(getRequestIdentity()).resolves.toMatchObject({
      actorIdentity: { id: "11111111-1111-4111-8111-111111111111" },
      effectiveIdentity: { id: "11111111-1111-4111-8111-111111111111" },
      isImpersonating: false,
    });
  });

  it("fails closed when the database context read errors", async () => {
    state.contextError = { code: "42501" };

    await expect(getRequestIdentity()).resolves.toMatchObject({
      effectiveIdentity: { id: "11111111-1111-4111-8111-111111111111" },
      isImpersonating: false,
    });
  });
});
