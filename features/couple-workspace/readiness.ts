import type { HomeworkProgressStatus } from "@/features/homework/presentation";
import { participantHomeworkIsComplete } from "@/features/homework/presentation";
import type { CoupleAssessmentStatus } from "@/features/assessments/couple-model";

export type CoupleWorkspaceReadinessInput = {
  completed: boolean;
  currentSession: { caseSessionId: string } | null;
  homeworkRequired: boolean;
  homework: { status: HomeworkProgressStatus } | null;
  assessments: { requiredForProgression: boolean; status: CoupleAssessmentStatus }[];
  assessmentsUnavailable?: boolean;
};

export function coupleWorkspaceIsReadyForNextSession(data: CoupleWorkspaceReadinessInput) {
  if (data.completed || !data.currentSession || data.assessmentsUnavailable) return false;
  if (data.homeworkRequired && !participantHomeworkIsComplete(data.homework?.status)) return false;
  return data.assessments.every((assessment) => !assessment.requiredForProgression || assessment.status === "completed");
}
