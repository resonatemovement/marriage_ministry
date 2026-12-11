import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  identity: vi.fn(),
  scope: vi.fn(),
  coachScope: vi.fn(),
  campusAccess: vi.fn(),
  from: vi.fn(),
  rows: new Map<string, unknown>(),
  calls: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: state.identity }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: () => ({ from: state.from }) }));
vi.mock("./workspace-queries", () => ({ getCounselorCaseScope: state.scope, getCurrentCoachCaseScope: state.coachScope }));
vi.mock("./view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: state.campusAccess }));

import { getViewAsCounselorSubmittedHomeworkReview } from "./view-as-homework-review";

function query(table: string) {
  const result = state.rows.get(table) ?? null;
  const filters: { kind: "eq" | "in" | "is" | "not"; column: string; value: unknown }[] = [];
  const matches = (value: unknown) => {
    const item = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
    return filters.every((filter) => {
      const field = item?.[filter.column] ?? null;
      if (filter.kind === "eq") return field === filter.value;
      if (filter.kind === "in") return Array.isArray(filter.value) && filter.value.includes(field);
      if (filter.kind === "is") return filter.value === null || filter.value === "null" ? field === null : field !== null;
      return filter.value === "null" ? field !== null : field === null;
    });
  };
  const resolved = () => Array.isArray(result) ? result.filter(matches) : matches(result) ? result : null;
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn((column: string, value: unknown) => { filters.push({ kind: "eq", column, value }); return builder; }),
    in: vi.fn((column: string, value: unknown) => { filters.push({ kind: "in", column, value }); return builder; }),
    is: vi.fn((column: string, value: unknown) => { filters.push({ kind: "is", column, value }); return builder; }),
    not: vi.fn((column: string, _operator: string, value: unknown) => { filters.push({ kind: "not", column, value }); return builder; }),
    order: vi.fn(() => builder),
    maybeSingle: vi.fn(async () => {
      const value = resolved();
      return { data: Array.isArray(value) ? (value as unknown[])[0] ?? null : value, error: null };
    }),
    then: (resolve: (value: { data: unknown; error: null }) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve({ data: resolved(), error: null }).then(resolve, reject),
  };
  state.calls.push(table);
  return builder;
}

function seedAuthorizedReview() {
  state.rows = new Map([
    ["homework_participant_progress", { id: "progress-a", assignment_revision_id: "revision-a", profile_id: "partner-a", status: "submitted", submitted_at: "2026-12-10T17:00:00Z" }],
    ["homework_assignment_revisions", { id: "revision-a", homework_assignment_id: "assignment-a", homework_version_id: "version-a" }],
    ["homework_assignments", { id: "assignment-a", counseling_case_id: "case-a", homework_id: "homework-a" }],
    ["case_assignments", { counseling_case_id: "case-a", assigned_group_id: "team-a", assignment_type: "counselor", ended_at: null }],
    ["groups", { id: "team-a", group_type: "counselor_team", active: true }],
    ["case_sessions", { counseling_case_id: "case-a", homework_assignment_revision_id: "revision-a", session_id: "session-a", title: "Connection", template_sequence_number: 2 }],
    ["sessions", { title: "Connection" }],
    ["homework_versions", { id: "version-a", page_manifest: [{ id: "page-a", title: "Page 1", position: 0 }] }],
    ["homework_version_blocks", [{ id: "block-a", homework_version_id: "version-a", block_type: "long_answer", position: 0, title: "What did you notice?", rich_text_content: { type: "doc", content: [] }, question_choices: null, is_required: true, description: null, page_id: "page-a" }]],
    ["homework_answers", [{ participant_progress_id: "progress-a", homework_version_block_id: "block-a", answer_text: "A saved answer", answer_value: null }]],
  ]);
}

describe("View as Counselor submitted Homework loader", () => {
  beforeEach(() => {
    state.identity.mockReset().mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-counselor", roles: ["counselor"] } });
    state.scope.mockReset().mockResolvedValue({ caseIds: ["case-a"], coupleContactCaseIds: [] });
    state.coachScope.mockReset().mockResolvedValue({ caseIds: ["case-a"], coupleContactCaseIds: [] });
    state.campusAccess.mockReset().mockResolvedValue({ kind: "direct", teamId: "team-a" });
    state.from.mockReset().mockImplementation(query);
    state.calls.length = 0;
    seedAuthorizedReview();
  });

  it("A: loads submitted answers for the selected Counselor's assigned Case", async () => {
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toMatchObject({
      progressId: "progress-a", caseId: "case-a", sessionTitle: "Connection", questions: [{ answerText: "A saved answer" }],
    });
    expect(state.scope).toHaveBeenCalledWith("selected-counselor");
    expect(state.calls).toContain("homework_answers");
  });

  it("B: uses the effective selected profile rather than the actor profile", async () => {
    await getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a");
    expect(state.scope).toHaveBeenCalledWith("selected-counselor");
  });

  it("C: denies a Case outside the selected Counselor scope before private reads", async () => {
    state.scope.mockResolvedValue({ caseIds: ["other-case"], coupleContactCaseIds: [] });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.from).not.toHaveBeenCalled();
  });

  it("D: denies a non-Counselor View as target", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-couple", roles: ["couple"] } });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.scope).not.toHaveBeenCalled();
  });

  it("E: denies an invalid or unavailable progress ID", async () => {
    state.rows.set("homework_participant_progress", null);
    await expect(getViewAsCounselorSubmittedHomeworkReview("invalid-progress", "case-a")).resolves.toBeNull();
  });

  it("F: denies an in-progress Homework row", async () => {
    state.rows.set("homework_participant_progress", { id: "progress-a", assignment_revision_id: "revision-a", status: "in_progress", submitted_at: null });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
  });

  it("G: denies a progress row whose assignment belongs to another Case", async () => {
    state.rows.set("homework_assignments", { id: "assignment-a", counseling_case_id: "other-case", homework_id: "homework-a" });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
  });

  it("H: requires the active Counselor assignment and team boundary", async () => {
    state.rows.set("groups", null);
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
  });

  it("I: preserves the submitted answer as a read-only projection", async () => {
    const review = await getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a");
    expect(review?.questions[0]).toMatchObject({ answerText: "A saved answer" });
    expect(state.calls).not.toContain("homework_audit_events");
  });

  it("J: leaves the normal non-impersonated RPC path to the existing loader", async () => {
    state.identity.mockResolvedValue({ isImpersonating: false, effectiveIdentity: { id: "counselor", roles: ["counselor"] } });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.scope).not.toHaveBeenCalled();
    expect(state.from).not.toHaveBeenCalled();
  });

  it("K: loads submitted answers for a supervised Case during Coach impersonation", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-coach", roles: ["coach"] } });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toMatchObject({
      progressId: "progress-a", caseId: "case-a", questions: [{ answerText: "A saved answer" }],
    });
    expect(state.coachScope).toHaveBeenCalledWith();
    expect(state.scope).not.toHaveBeenCalled();
  });

  it("allows only the effective Lead's direct Case and active Campus Lead team", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.rows.set("groups", { id: "team-a", group_type: "campus_lead_team", active: true });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toMatchObject({ questions: [{ answerText: "A saved answer" }] });
    expect(state.campusAccess).toHaveBeenCalledWith("case-a");
    state.campusAccess.mockResolvedValueOnce({ kind: "supervisory", teamId: "team-a" });
    state.calls.length = 0;
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("denies a stale direct Case assignment before returning private answers", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.rows.set("groups", { id: "team-a", group_type: "campus_lead_team", active: true });
    state.rows.set("case_assignments", { counseling_case_id: "case-a", assigned_group_id: "team-a", assignment_type: "counselor", ended_at: "2026-12-01" });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.calls).not.toContain("homework_answers");
  });

  it("denies a changed direct team before querying answers", async () => {
    state.identity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { id: "selected-lead", roles: ["campus_lead"] } });
    state.rows.set("case_assignments", { counseling_case_id: "case-a", assigned_group_id: "different-team", assignment_type: "counselor", ended_at: null });
    await expect(getViewAsCounselorSubmittedHomeworkReview("progress-a", "case-a")).resolves.toBeNull();
    expect(state.calls).not.toContain("homework_answers");
  });
});
