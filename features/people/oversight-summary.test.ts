import { describe, expect, it } from "vitest";
import { assessmentCompletionLabel, campusSessionSummary, homeworkCompletionLabel } from "./oversight-summary";

describe("Campus Lead Couple oversight labels", () => {
  it("uses the shared empty, partial, and complete Homework wording", () => {
    expect(homeworkCompletionLabel(null)).toBe("No current Homework");
    expect(homeworkCompletionLabel({ assigned: false, submitted: 0, participants: 0 })).toBe("No current Homework");
    expect(homeworkCompletionLabel({ assigned: true, submitted: 1, participants: 2 })).toBe("1/2 submitted");
    expect(homeworkCompletionLabel({ assigned: true, submitted: 2, participants: 2 })).toBe("2/2 submitted");
  });

  it("uses the shared empty, partial, and complete Assessment wording", () => {
    expect(assessmentCompletionLabel(null)).toBe("No Assessment assigned");
    expect(assessmentCompletionLabel({ assigned: 0, submitted: 0 })).toBe("No Assessment assigned");
    expect(assessmentCompletionLabel({ assigned: 2, submitted: 1 })).toBe("1/2 submitted");
    expect(assessmentCompletionLabel({ assigned: 2, submitted: 2 })).toBe("2/2 submitted");
  });

  it("distinguishes active, matched initial, and absent Sessions", () => {
    const base = { homework: null, assessments: null };
    expect(campusSessionSummary({ ...base, currentSessionId: "session-1", session: "Session 1 of 6", caseStatus: "active" })).toEqual({ label: "Current Session", value: "Session 1 of 6" });
    expect(campusSessionSummary({ ...base, currentSessionId: null, session: "Initial Meeting", caseStatus: "matched" })).toEqual({ label: "Next Planned Session", value: "Initial Meeting" });
    expect(campusSessionSummary({ ...base, currentSessionId: null, session: "Initial Meeting", caseStatus: null })).toEqual({ label: "Current Session", value: "No active counseling Session" });
  });
});
