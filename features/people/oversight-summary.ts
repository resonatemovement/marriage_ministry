export type CoupleOversightProgress = {
  session: string | null;
  currentSessionId: string | null;
  caseStatus: string | null;
  homework: { assigned: boolean; submitted: number; participants: number } | null;
  assessments: { assigned: number; submitted: number } | null;
};

export function homeworkCompletionLabel(homework: CoupleOversightProgress["homework"]) {
  if (!homework?.assigned) return "No current Homework";
  return `${homework.submitted}/${homework.participants} submitted`;
}

export function assessmentCompletionLabel(assessments: CoupleOversightProgress["assessments"]) {
  if (!assessments?.assigned) return "No Assessment assigned";
  return `${assessments.submitted}/${assessments.assigned} submitted`;
}

export function campusSessionSummary(progress: CoupleOversightProgress) {
  if (progress.currentSessionId) return { label: "Current Session", value: progress.session ?? "Active Session" };
  if (progress.caseStatus === "matched") return { label: "Next Planned Session", value: "Initial Meeting" };
  return { label: "Current Session", value: "No active counseling Session" };
}
