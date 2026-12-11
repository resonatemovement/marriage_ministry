export type CoachCaseAssignment = {
  counseling_case_id: string;
  assigned_group_id: string | null;
  assignment_type: string;
  ended_at: string | null;
};

export type CoachCaseScope = {
  caseIds: string[];
  coupleContactCaseIds: string[];
};

/** Projects only active direct assignments belonging to the requested active team set. */
export function coachCaseScope(
  assignments: readonly CoachCaseAssignment[],
  activeCoachTeamIds: readonly string[],
  assignmentTypes: readonly string[] = ["counselor"],
): CoachCaseScope {
  const activeTeamIds = new Set(activeCoachTeamIds);
  const allowedAssignmentTypes = new Set(assignmentTypes);
  const caseIds = new Set<string>();
  const coupleContactCaseIds = new Set<string>();

  assignments.forEach((assignment) => {
    if (
      assignment.ended_at !== null ||
      !assignment.assigned_group_id ||
      !activeTeamIds.has(assignment.assigned_group_id) ||
      !allowedAssignmentTypes.has(assignment.assignment_type)
    ) return;

    caseIds.add(assignment.counseling_case_id);
    coupleContactCaseIds.add(assignment.counseling_case_id);
  });

  return { caseIds: [...caseIds], coupleContactCaseIds: [...coupleContactCaseIds] };
}
