import { describe, expect, it } from "vitest";

import { coupleWorkspaceIsReadyForNextSession, type CoupleWorkspaceReadinessInput } from "./readiness";

const ready: CoupleWorkspaceReadinessInput = {
  completed: false,
  currentSession: { caseSessionId: "current-session" },
  homeworkRequired: true,
  homework: { status: "submitted" },
  assessments: [{ requiredForProgression: true, status: "completed" }],
};

describe("Couple Workspace next Session readiness", () => {
  it("requires this partner's required Homework and Assessment completion", () => {
    expect(coupleWorkspaceIsReadyForNextSession(ready)).toBe(true);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, homework: { status: "in_progress" } })).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, assessments: [{ requiredForProgression: true, status: "in_progress" }] })).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, assessments: [{ requiredForProgression: true, status: "unavailable" }] })).toBe(false);
  });

  it("does not let optional assignments block readiness", () => {
    expect(coupleWorkspaceIsReadyForNextSession({
      ...ready,
      assessments: [{ requiredForProgression: false, status: "not_started" }],
    })).toBe(true);
  });

  it("uses the current partner's status independently", () => {
    const firstPartner = { ...ready, homework: { status: "reviewed" as const } };
    const secondPartner = { ...ready, homework: { status: "not_started" as const } };
    expect(coupleWorkspaceIsReadyForNextSession(firstPartner)).toBe(true);
    expect(coupleWorkspaceIsReadyForNextSession(secondPartner)).toBe(false);
  });

  it("hides before a Session is established, when assessments are unavailable, and after counseling is completed", () => {
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, currentSession: null })).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, assessmentsUnavailable: true })).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, completed: true })).toBe(false);
  });

  it("hides again when a newly applicable required assignment is incomplete and recalculates on Session transition", () => {
    const newlyAssigned = { ...ready, assessments: [...ready.assessments, { requiredForProgression: true, status: "not_started" as const }] };
    expect(coupleWorkspaceIsReadyForNextSession(newlyAssigned)).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...newlyAssigned, currentSession: { caseSessionId: "next-session" }, assessments: [{ requiredForProgression: true, status: "not_started" }] })).toBe(false);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, currentSession: { caseSessionId: "next-session" } })).toBe(true);
  });

  it("counts submitted and reviewed Homework as complete and ignores Homework when it is not required", () => {
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, homework: { status: "reviewed" } })).toBe(true);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, homeworkRequired: false, homework: null })).toBe(true);
    expect(coupleWorkspaceIsReadyForNextSession({ ...ready, homeworkRequired: true, homework: null })).toBe(false);
  });
});
