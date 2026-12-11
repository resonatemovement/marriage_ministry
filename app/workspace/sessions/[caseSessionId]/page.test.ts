import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  roles: ["campus_lead"] as string[], impersonating: true,
  parent: { counseling_case_id: "direct-case" } as { counseling_case_id: string } | null,
  error: null as null | { message: string },
  access: { kind: "direct", teamId: "lead-team" } as { kind: "direct" | "supervisory"; teamId: string } | null,
  selectedId: "" as string,
  getSession: vi.fn(async () => null),
  getAccess: vi.fn(async () => mocks.access),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not found"); }), redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("@/lib/auth/session", () => ({ requireDefaultWorkspace: vi.fn(async () => ({ identity: { id: "selected-lead", roles: mocks.roles, isImpersonating: mocks.impersonating } })) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ from: (table: string) => {
  if (table !== "case_sessions") throw new Error("unexpected table");
  const query = { select: (columns: string) => { if (columns !== "counseling_case_id") throw new Error("unexpected columns"); return query; }, eq: (_column: string, id: string) => { mocks.selectedId = id; return query; }, maybeSingle: async () => ({ data: mocks.parent, error: mocks.error }) };
  return query;
} })) }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: mocks.getAccess, isCaseInImpersonatedCoachScope: vi.fn(), isCaseInImpersonatedCounselorScope: vi.fn() }));
vi.mock("@/features/couple-workspace/queries", () => ({ getCoupleSessionViewData: mocks.getSession }));
vi.mock("@/features/couple-workspace/session-view", () => ({ CoupleSessionView: () => null }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: () => null }));

import CoupleSessionRoute from "./page";
const load = () => CoupleSessionRoute({ params: Promise.resolve({ caseSessionId: "session-1" }), searchParams: Promise.resolve({}) });

describe("direct Session URL under effective Campus Lead", () => {
  beforeEach(() => {
    mocks.roles = ["campus_lead"]; mocks.impersonating = true;
    mocks.parent = { counseling_case_id: "direct-case" }; mocks.error = null;
    mocks.access = { kind: "direct", teamId: "lead-team" }; mocks.selectedId = "";
    mocks.getAccess.mockClear(); mocks.getSession.mockClear();
  });

  it("resolves the parent Case, then redirects direct care to its scoped Case page", async () => {
    await expect(load()).rejects.toThrow("redirect:/workspace/cases/direct-case");
    expect(mocks.selectedId).toBe("session-1");
    expect(mocks.getAccess).toHaveBeenCalledWith("direct-case");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("routes supervised care to existing oversight summary permissions", async () => {
    mocks.parent = { counseling_case_id: "supervised-case" };
    mocks.access = { kind: "supervisory", teamId: "coach-team" };
    await expect(load()).rejects.toThrow("redirect:/workspace/oversight/teams/coach-team/cases/supervised-case");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it.each([null, { kind: "direct", teamId: "lead-team" }] as const)("denies missing parent or unrelated Case without loading private Session data", async (access) => {
    if (access) mocks.parent = null;
    else mocks.access = null;
    await expect(load()).rejects.toThrow("not found");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("fails closed when the Session parent lookup fails", async () => {
    mocks.error = { message: "unavailable" };
    await expect(load()).rejects.toThrow("not found");
    expect(mocks.getAccess).not.toHaveBeenCalled();
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("preserves normal Super Admin navigation", async () => {
    mocks.roles = ["super_admin"]; mocks.impersonating = false;
    await expect(load()).rejects.toThrow("redirect:/workspace");
    expect(mocks.getAccess).not.toHaveBeenCalled();
  });

  it("preserves normal Campus Lead navigation", async () => {
    mocks.impersonating = false;
    await expect(load()).rejects.toThrow("redirect:/workspace");
    expect(mocks.getAccess).not.toHaveBeenCalled();
  });
});
