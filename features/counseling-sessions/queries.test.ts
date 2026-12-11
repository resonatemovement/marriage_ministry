import { describe, expect, it, vi } from "vitest";

import { counselingSessionQueryFailure } from "./query-diagnostics";
import { applyCounselorCaseScope } from "./queries";

vi.mock("server-only", () => ({}));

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
