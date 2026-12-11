import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentCampusLeadCaseScope: vi.fn(),
  getCurrentCoachCaseScope: vi.fn(),
  filters: [] as { table: string; method: string; args: unknown[] }[],
}));

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createClient }));
vi.mock("server-only", () => ({}));
vi.mock("./workspace-queries", () => ({ getCurrentCampusLeadCaseScope: mocks.getCurrentCampusLeadCaseScope, getCurrentCoachCaseScope: mocks.getCurrentCoachCaseScope }));
vi.mock("./view-as-scope", () => ({ getImpersonatedCounselorCaseScope: vi.fn(async () => null) }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: vi.fn() }));

import { getCounselingSessionCard, getCounselingSessionCards } from "./queries";

function createQuery(table: string) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "in", "order"]) {
    query[method] = (...args: unknown[]) => {
      mocks.filters.push({ table, method, args });
      return query;
    };
  }
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [], error: null }));
  return query;
}

describe("Counseling Sessions Coach workspace query scope", () => {
  beforeEach(() => {
    mocks.filters.length = 0;
    mocks.getCurrentCoachCaseScope.mockReset();
    mocks.getCurrentCampusLeadCaseScope.mockReset();
    mocks.getCurrentCoachCaseScope.mockResolvedValue({ caseIds: ["assigned-case"], coupleContactCaseIds: [] });
    mocks.getCurrentCampusLeadCaseScope.mockResolvedValue({ caseIds: ["lead-case"], coupleContactCaseIds: [] });
    mocks.createClient.mockResolvedValue({
      from: (table: string) => createQuery(table),
      rpc: () => Promise.resolve({ data: [], error: null }),
    });
  });

  it("applies the Coach scope in the database query before projecting cards", async () => {
    await getCounselingSessionCards("coach");

    expect(mocks.getCurrentCoachCaseScope).toHaveBeenCalledOnce();
    expect(mocks.filters).toContainEqual({ table: "counseling_cases", method: "in", args: ["id", ["assigned-case"]] });
    expect(mocks.filters).toContainEqual({ table: "case_session_meetings", method: "in", args: ["counseling_case_id", ["assigned-case"]] });
    expect(mocks.filters).toContainEqual({ table: "case_sessions", method: "in", args: ["counseling_case_id", ["assigned-case"]] });
    expect(mocks.filters).toContainEqual({ table: "homework_assignments", method: "in", args: ["counseling_case_id", ["assigned-case"]] });
  });

  it("keeps a direct Case-card lookup scoped in the active Coach workspace", async () => {
    await getCounselingSessionCard("unassigned-case", "coach");

    expect(mocks.getCurrentCoachCaseScope).toHaveBeenCalledOnce();
    expect(mocks.filters).toContainEqual({ table: "counseling_cases", method: "in", args: ["id", ["assigned-case"]] });
  });

  it("returns an empty direct Sessions workspace when only supervised Cases exist", async () => {
    mocks.getCurrentCoachCaseScope.mockResolvedValue({ caseIds: [], coupleContactCaseIds: [] });
    await expect(getCounselingSessionCards("coach")).resolves.toEqual([]);
    expect(mocks.filters.some(({ table }) => table === "counseling_cases")).toBe(false);
  });

  it("preserves the existing unscoped Admin visibility path", async () => {
    await getCounselingSessionCard("admin-visible-case", "admin");

    expect(mocks.getCurrentCoachCaseScope).not.toHaveBeenCalled();
    expect(mocks.filters.some(({ table, method }) => table === "counseling_cases" && method === "in")).toBe(false);
  });

  it("restricts a direct Couple details Session summary lookup to its authorized Case", async () => {
    await getCounselingSessionCard("admin-visible-case", "admin");

    expect(mocks.filters).toContainEqual({ table: "counseling_cases", method: "eq", args: ["id", "admin-visible-case"] });
    expect(mocks.filters).toContainEqual({ table: "case_session_meetings", method: "eq", args: ["counseling_case_id", "admin-visible-case"] });
    expect(mocks.filters).toContainEqual({ table: "case_sessions", method: "eq", args: ["counseling_case_id", "admin-visible-case"] });
    expect(mocks.filters).toContainEqual({ table: "homework_assignments", method: "eq", args: ["counseling_case_id", "admin-visible-case"] });
  });

  it("leaves non-Coach workspace visibility behavior unchanged", async () => {
    await getCounselingSessionCards("counselor");

    expect(mocks.getCurrentCoachCaseScope).not.toHaveBeenCalled();
    expect(mocks.filters.some(({ method }) => method === "in")).toBe(false);
  });

  it("applies only the Campus Lead's direct Case scope to its Sessions workspace", async () => {
    await getCounselingSessionCards("campus_lead");

    expect(mocks.getCurrentCampusLeadCaseScope).toHaveBeenCalledOnce();
    expect(mocks.filters).toContainEqual({ table: "counseling_cases", method: "in", args: ["id", ["lead-case"]] });
    expect(mocks.filters).toContainEqual({ table: "case_session_meetings", method: "in", args: ["counseling_case_id", ["lead-case"]] });
  });
});
