export type AssessmentReturnContext = "workspace" | "assessments";

/** Only these internal Couple destinations may be used as assessment return context. */
export function parseAssessmentReturnContext(value: unknown): AssessmentReturnContext {
  return value === "workspace" ? "workspace" : "assessments";
}

export function getAssessmentReturnHref(context: AssessmentReturnContext) {
  return context === "workspace" ? "/workspace" : "/workspace/assessments";
}

export function getAssessmentHref(assignmentId: string, context: AssessmentReturnContext) {
  return `/workspace/assessments/${encodeURIComponent(assignmentId)}?from=${context}`;
}
