import { describe, expect, it, vi } from "vitest";

const supabaseMock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => supabaseMock) }));

import { counselingSessionQueryFailure } from "./query-diagnostics";
import { applyCounselorCaseScope, getHomeworkReopenEligibility } from "./queries";

vi.mock("server-only", () => ({}));

describe("Homework reopen eligibility query", () => {
  it("uses the canonical case-scoped database eligibility RPC", async () => {
    supabaseMock.rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(getHomeworkReopenEligibility("case-1")).resolves.toBe(true);
    expect(supabaseMock.rpc).toHaveBeenCalledWith("get_homework_reopen_eligibility", { target_case_id: "case-1" });
  });
  it("fails closed for missing cases, false results, and RPC errors", async () => {
    await expect(getHomeworkReopenEligibility("")).resolves.toBe(false);
    supabaseMock.rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(getHomeworkReopenEligibility("case-2")).resolves.toBe(false);
    supabaseMock.rpc.mockResolvedValueOnce({ data: true, error: { code: "42501" } });
    await expect(getHomeworkReopenEligibility("case-3")).resolves.toBe(false);
  });
});

describe("Counseling Sessions query diagnostics", () => {
  it("applies the selected Counselor allowlist to case, meetings, sessions, and homework queries", () => {
    const calls: unknown[][] = [];
    const queries = Array.from({ length: 4 }, () => ({ in(column: string, values: string[]) { calls.push([column, values]); return this; } }));
    expect(applyCounselorCaseScope(queries, ["case-a"])).toBe(true);
    expect(calls).toEqual([["id", ["case-a"]], ["counseling_case_id", ["case-a"]], ["counseling_case_id", ["case-a"]], ["counseling_case_id", ["case-a"]]]);
    calls.length = 0;
    expect(applyCounselorCaseScope(queries, [])).toBe(false);
    expect(calls).toEqual([]);
  });
  it("identifies the failing data source without exposing it to the browser", () => {
    expect(counselingSessionQueryFailure({ error: null }, { error: null }, { error: null }, { error: null }, { error: { code: "42P17", message: "infinite recursion" } }, { error: null }, { error: null })).toEqual({ query: "assignmentsResult", code: "42P17", message: "infinite recursion" });
  });

  it("identifies a failed case-scoped Couple identity projection", () => {
    expect(counselingSessionQueryFailure({ error: null }, { error: null }, { error: null }, { error: null }, { error: null }, { error: null }, { error: { code: "42501", message: "permission denied" } })).toEqual({ query: "identityResult", code: "42501", message: "permission denied" });
  });

  it("attributes published material option failures without hiding the database error", () => {
    expect(counselingSessionQueryFailure({ error: null }, { error: null }, { error: null }, { error: null }, { error: null }, { error: { code: "42501", message: "permission denied" } }, { error: null })).toEqual({ query: "materialOptionsResult", code: "42501", message: "permission denied" });
  });
});
