import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCoupleReadContext } from "@/features/couple-workspace/read-context";
import type { Database } from "@/types/database.generated";
import { assessmentStatus, type CoupleAssessmentHistoryItem, type CoupleAssessmentPartnerResults, type CoupleAssessmentQuestion, type CoupleAssessmentResult, type CoupleAssessmentStatus } from "./couple-model";

export type CoupleAssessmentSummary = {
  assignmentId: string;
  title: string;
  description: string | null;
  sessionTitle: string;
  status: CoupleAssessmentStatus;
  requiredForProgression: boolean;
  participantName: string;
  primaryResults: string[];
};

export type CoupleAssessmentData = CoupleAssessmentSummary & {
  profileName: string;
  attemptId: string | null;
  activeRetakeId: string | null;
  activeRetakeAnswers: Record<string, string>;
  questions: CoupleAssessmentQuestion[];
  answers: Record<string, string>;
  results: CoupleAssessmentResult[];
  history: CoupleAssessmentHistoryItem[];
  partnerResults: CoupleAssessmentPartnerResults | null;
};

export class CoupleAssessmentAuthorizationError extends Error {
  constructor() {
    super("Assessment authorization failed.");
    this.name = "CoupleAssessmentAuthorizationError";
  }
}

function assessmentQueryFailure(message: string, operation: string, error: { code?: string | null; message?: string | null } | null): Error {
  const code = typeof error?.code === "string" ? error.code : "unknown";
  const detail = typeof error?.message === "string" ? error.message : "unknown";
  console.error(`[Couple Assessments] Query failure: ${operation}`, `code=${code}`, `message=${detail}`);
  if (code === "42501" || code === "PGRST301") return new CoupleAssessmentAuthorizationError();
  return new Error(message);
}

export async function getCurrentCoupleAssessmentSummaries(profileId: string): Promise<CoupleAssessmentSummary[]> {
  const context = await getCoupleReadContext(profileId);
  return context ? getCoupleAssessmentSummaries(context.caseId, profileId) : [];
}

export async function getCoupleAssessmentSummaries(caseId: string, profileId: string): Promise<CoupleAssessmentSummary[]> {
  const context = await getCoupleReadContext(profileId);
  if (!context || context.caseId !== caseId) return [];
  const supabase = context.client;
  const { data: assignments, error } = await supabase.from("assessment_participant_assignments")
    .select("id,assessment_schedule_id").eq("counseling_case_id", caseId).eq("profile_id", profileId).order("assigned_at");
  if (error) throw assessmentQueryFailure("Assessments are unavailable.", "participant assignments", error);
  const assignmentRows = assignments ?? [];
  if (!assignmentRows.length) return [];
  const scheduleIds = [...new Set(assignmentRows.map((row) => row.assessment_schedule_id))];
  const { data: schedules, error: scheduleError } = await supabase.from("assessment_case_schedules")
    .select("id,assessment_id,assessment_version_id,session_id,case_session_id,required_for_progression").in("id", scheduleIds);
  if (scheduleError) throw assessmentQueryFailure("Assessments are unavailable.", "case schedules", scheduleError);
  const scheduleRows = schedules ?? [];
  if (!scheduleRows.length) return [];
  const [{ data: definitions, error: definitionsError }, { data: sessions, error: sessionsError }, { data: attempts, error: attemptsError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("assessment_definitions").select("id,title,description").in("id", [...new Set(scheduleRows.map((row) => row.assessment_id))]),
    supabase.from("sessions").select("id,title").in("id", [...new Set(scheduleRows.map((row) => row.session_id))]),
    supabase.from("assessment_attempts").select("id,participant_assignment_id,status,attempt_number").in("participant_assignment_id", assignmentRows.map((row) => row.id)).eq("profile_id", profileId).order("attempt_number", { ascending: false }),
    supabase.from("profiles").select("first_name,last_name").eq("id", profileId).maybeSingle(),
  ]);
  if (definitionsError || sessionsError || attemptsError || profileError) throw assessmentQueryFailure("Assessments are unavailable.", "summary details", definitionsError ?? sessionsError ?? attemptsError ?? profileError);
  const definitionById = new Map((definitions ?? []).map((row) => [row.id, { title: row.title, description: row.description }]));
  const sessionById = new Map((sessions ?? []).map((row) => [row.id, row.title]));
  const initialAttemptByAssignment = new Map((attempts ?? []).filter((row) => row.attempt_number === 1).map((row) => [row.participant_assignment_id, row]));
  const latestSubmittedAttemptByAssignment = new Map<string, NonNullable<typeof attempts>[number]>();
  for (const attempt of attempts ?? []) {
    if (attempt.status === "submitted" && !latestSubmittedAttemptByAssignment.has(attempt.participant_assignment_id)) {
      latestSubmittedAttemptByAssignment.set(attempt.participant_assignment_id, attempt);
    }
  }
  const completedAttemptIds = (attempts ?? []).filter((row) => row.status === "submitted").map((row) => row.id);
  const primaryLabelsByAttempt = new Map<string, string[]>();
  if (completedAttemptIds.length) {
    const { data: scoreRows, error: scoresError } = await supabase.from("assessment_attempt_scores").select("attempt_id,category_id,is_primary").in("attempt_id", completedAttemptIds).eq("is_primary", true);
    if (scoresError) throw assessmentQueryFailure("Assessments are unavailable.", "attempt scores", scoresError);
    const scores = scoreRows ?? [];
    const categoryIds = [...new Set(scores.map((row) => row.category_id))];
    const { data: categoryRows, error: categoriesError } = categoryIds.length
      ? await supabase.from("assessment_categories").select("id,label").in("id", categoryIds)
      : { data: [], error: null };
    if (categoriesError) throw assessmentQueryFailure("Assessments are unavailable.", "score categories", categoriesError);
    const labelById = new Map((categoryRows ?? []).map((row) => [row.id, row.label]));
    for (const row of scores) {
      const label = labelById.get(row.category_id);
      if (label) primaryLabelsByAttempt.set(row.attempt_id, [...(primaryLabelsByAttempt.get(row.attempt_id) ?? []), label]);
    }
  }
  const participantName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || "You";
  const versions = [...new Set(scheduleRows.filter((row) => row.case_session_id).map((row) => row.assessment_version_id))];
  const { data: questions, error: questionError } = versions.length
    ? await supabase.from("assessment_questions").select("assessment_version_id,id,assessment_choices(id)").in("assessment_version_id", versions)
    : { data: [], error: null };
  if (questionError) throw assessmentQueryFailure("Assessments are unavailable.", "assessment questions", questionError);
  const usableQuestionCounts = new Map<string, { total: number; usable: number }>();
  for (const question of questions ?? []) {
    const counts = usableQuestionCounts.get(question.assessment_version_id) ?? { total: 0, usable: 0 };
    counts.total += 1;
    if (question.assessment_choices?.length === 2) counts.usable += 1;
    usableQuestionCounts.set(question.assessment_version_id, counts);
  }
  const scheduleById = new Map(scheduleRows.map((row) => [row.id, row]));
  return assignmentRows.flatMap((assignment) => {
    const schedule = scheduleById.get(assignment.assessment_schedule_id);
    if (!schedule) return [];
    const attempt = initialAttemptByAssignment.get(assignment.id) ?? null;
    const latestSubmittedAttempt = latestSubmittedAttemptByAssignment.get(assignment.id) ?? null;
    const counts = usableQuestionCounts.get(schedule.assessment_version_id);
    const hasQuestions = Boolean(schedule.case_session_id && counts?.total && counts.usable === counts.total);
    const definition = definitionById.get(schedule.assessment_id);
    return [{ assignmentId: assignment.id, title: definition?.title ?? "Assessment", description: definition?.description ?? null, sessionTitle: sessionById.get(schedule.session_id) ?? "Assigned Session", status: assessmentStatus(attempt, hasQuestions), requiredForProgression: schedule.required_for_progression, participantName, primaryResults: latestSubmittedAttempt ? primaryLabelsByAttempt.get(latestSubmittedAttempt.id) ?? [] : [] }];
  });
}

export async function getCoupleAssessment(profileId: string, assignmentId: string): Promise<CoupleAssessmentData | null> {
  const context = await getCoupleReadContext(profileId);
  if (!context) return null;
  const supabase = context.client;
  const { data: assignment, error } = await supabase.from("assessment_participant_assignments")
    .select("id,assessment_schedule_id,profile_id").eq("id", assignmentId).eq("profile_id", profileId).eq("counseling_case_id", context.caseId).maybeSingle();
  if (error) throw assessmentQueryFailure("Assessment is unavailable.", "participant assignment", error);
  if (!assignment) return null;
  const { data: schedule, error: scheduleError } = await supabase.from("assessment_case_schedules")
    .select("id,assessment_id,assessment_version_id,session_id,case_session_id,required_for_progression").eq("id", assignment.assessment_schedule_id).maybeSingle();
  if (scheduleError) throw assessmentQueryFailure("Assessment is unavailable.", "assessment schedule", scheduleError);
  if (!schedule) return null;
  const [{ data: definition, error: definitionError }, { data: session, error: sessionError }, { data: attempts, error: attemptsError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("assessment_definitions").select("title,description").eq("id", schedule.assessment_id).maybeSingle(),
    supabase.from("sessions").select("title").eq("id", schedule.session_id).maybeSingle(),
    supabase.from("assessment_attempts").select("id,status,attempt_number,submitted_at").eq("participant_assignment_id", assignment.id).eq("profile_id", profileId).order("attempt_number", { ascending: false }),
    supabase.from("profiles").select("first_name,last_name").eq("id", profileId).maybeSingle(),
  ]);
  if (definitionError || sessionError || attemptsError || profileError) throw assessmentQueryFailure("Assessment is unavailable.", "assessment details", definitionError ?? sessionError ?? attemptsError ?? profileError);
  const ownAttempts = attempts ?? [];
  const initialAttempt = ownAttempts.find((row) => row.attempt_number === 1) ?? null;
  const activeRetake = ownAttempts.find((row) => row.attempt_number > 1 && row.status === "in_progress") ?? null;
  const submittedAttempts = ownAttempts.filter((row) => row.status === "submitted" && row.submitted_at);
  const { data: questionRows, error: questionsError } = schedule.case_session_id
    ? await supabase.from("assessment_questions").select("id,position,prompt,assessment_choices(id,position,label)").eq("assessment_version_id", schedule.assessment_version_id).order("position")
    : { data: [], error: null };
  if (questionsError) throw assessmentQueryFailure("Assessment is unavailable.", "assessment questions", questionsError);
  const questions: CoupleAssessmentQuestion[] = (questionRows ?? []).map((question) => ({
    id: question.id, position: question.position, prompt: question.prompt,
    choices: [...(question.assessment_choices ?? [])].sort((a, b) => a.position - b.position).map(({ id, position, label }) => ({ id, position, label })),
  }));
  const answersByAttempt = new Map<string, Record<string, string>>();
  const attemptIds = [...new Set([initialAttempt?.status === "in_progress" ? initialAttempt.id : null, activeRetake?.id ?? null].filter((id): id is string => Boolean(id)))];
  // RLS separately authorizes the active Super Admin actor. This query is
  // explicitly restricted to the selected participant's in-progress attempts.
  if (attemptIds.length) {
    const { data: responseRows, error: responsesError } = await supabase.from("assessment_responses").select("attempt_id,question_id,choice_id").in("attempt_id", attemptIds).eq("profile_id", profileId);
    if (responsesError) throw assessmentQueryFailure("Assessment responses are unavailable.", "assessment responses", responsesError);
    for (const response of responseRows ?? []) answersByAttempt.set(response.attempt_id, { ...(answersByAttempt.get(response.attempt_id) ?? {}), [response.question_id]: response.choice_id });
  }
  const submittedAttemptIds = submittedAttempts.map((row) => row.id);
  const { data: allScoreRows, error: scoresError } = submittedAttemptIds.length
    ? await supabase.from("assessment_attempt_scores").select("attempt_id,category_id,score,rank,is_primary").in("attempt_id", submittedAttemptIds)
    : { data: [], error: null };
  if (scoresError) throw assessmentQueryFailure("Assessment results are unavailable.", "assessment results", scoresError);
  const categoryIds = [...new Set((allScoreRows ?? []).map((score) => score.category_id))];
  const { data: categories, error: categoriesError } = categoryIds.length
    ? await supabase.from("assessment_categories").select("id,label").in("id", categoryIds)
    : { data: [], error: null };
  if (categoriesError) throw assessmentQueryFailure("Assessment results are unavailable.", "assessment result categories", categoriesError);
  const labels = new Map((categories ?? []).map((category) => [category.id, category.label]));
  const resultsByAttempt = new Map<string, CoupleAssessmentResult[]>();
  for (const score of allScoreRows ?? []) {
    const label = labels.get(score.category_id);
    if (label) resultsByAttempt.set(score.attempt_id, [...(resultsByAttempt.get(score.attempt_id) ?? []), { label, score: score.score, rank: score.rank, isPrimary: score.is_primary }]);
  }
  const history: CoupleAssessmentHistoryItem[] = submittedAttempts.flatMap((row) => row.submitted_at
    ? [{ attemptNumber: row.attempt_number, submittedAt: row.submitted_at, results: resultsByAttempt.get(row.id) ?? [] }]
    : []);
  const latestHistory = history[0];
  const profileName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || "You";
  const ownInitialComplete = initialAttempt?.status === "submitted";
  let partnerResults: CoupleAssessmentPartnerResults | null = null;
  if (schedule.case_session_id && ownInitialComplete) {
    partnerResults = await getPartnerResults(supabase, context.caseId, schedule.id, profileId, assignment.id);
  }
  return {
    assignmentId: assignment.id, title: definition?.title ?? "Assessment", description: definition?.description ?? null, sessionTitle: session?.title ?? "Assigned Session",
    status: assessmentStatus(initialAttempt, questions.length > 0 && questions.every((question) => question.choices.length === 2)),
    requiredForProgression: schedule.required_for_progression,
    participantName: profileName,
    primaryResults: (latestHistory?.results ?? []).filter((result) => result.isPrimary).map((result) => result.label),
    profileName,
    attemptId: initialAttempt?.status === "in_progress" ? initialAttempt.id : null,
    activeRetakeId: activeRetake?.id ?? null,
    activeRetakeAnswers: activeRetake ? answersByAttempt.get(activeRetake.id) ?? {} : {},
    questions,
    answers: initialAttempt?.status === "in_progress" ? answersByAttempt.get(initialAttempt.id) ?? {} : {},
    results: latestHistory?.results ?? [], history, partnerResults,
  };
}

async function getPartnerResults(
  supabase: SupabaseClient<Database>,
  caseId: string,
  scheduleId: string,
  profileId: string,
  ownAssignmentId: string,
): Promise<CoupleAssessmentPartnerResults | null> {
  const { data: partnerAssignment, error: assignmentError } = await supabase.from("assessment_participant_assignments")
    .select("id,profile_id").eq("counseling_case_id", caseId).eq("assessment_schedule_id", scheduleId)
    .neq("profile_id", profileId).limit(1).maybeSingle();
  if (assignmentError) throw assessmentQueryFailure("Partner results are unavailable.", "partner assignment", assignmentError);
  if (!partnerAssignment) return null;

  const { data: initialAttempts, error: initialError } = await supabase.from("assessment_attempts")
    .select("participant_assignment_id,status").in("participant_assignment_id", [ownAssignmentId, partnerAssignment.id]).eq("attempt_number", 1);
  if (initialError) throw assessmentQueryFailure("Partner results are unavailable.", "partner initial attempts", initialError);
  if (![ownAssignmentId, partnerAssignment.id].every((id) => initialAttempts?.some((attempt) => attempt.participant_assignment_id === id && attempt.status === "submitted"))) return null;

  const [{ data: latestAttempt, error: attemptError }, { data: partnerProfile, error: profileError }] = await Promise.all([
    supabase.from("assessment_attempts").select("id,submitted_at").eq("participant_assignment_id", partnerAssignment.id).eq("status", "submitted").order("attempt_number", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("first_name,last_name").eq("id", partnerAssignment.profile_id).maybeSingle(),
  ]);
  if (attemptError || profileError) throw assessmentQueryFailure("Partner results are unavailable.", "partner result details", attemptError ?? profileError);
  if (!latestAttempt?.submitted_at) return null;

  const { data: scoreRows, error: scoreError } = await supabase.from("assessment_attempt_scores")
    .select("category_id,score,rank,is_primary").eq("attempt_id", latestAttempt.id).order("rank");
  if (scoreError) throw assessmentQueryFailure("Partner results are unavailable.", "partner scores", scoreError);
  const categoryIds = [...new Set((scoreRows ?? []).map(({ category_id }) => category_id))];
  const { data: categoryRows, error: categoryError } = categoryIds.length
    ? await supabase.from("assessment_categories").select("id,label").in("id", categoryIds)
    : { data: [], error: null };
  if (categoryError) throw assessmentQueryFailure("Partner results are unavailable.", "partner result categories", categoryError);
  const labels = new Map((categoryRows ?? []).map(({ id, label }) => [id, label]));
  const name = [partnerProfile?.first_name, partnerProfile?.last_name].filter(Boolean).join(" ") || "Your partner";
  return {
    name,
    submittedAt: latestAttempt.submitted_at,
    results: (scoreRows ?? []).flatMap((score) => {
      const label = labels.get(score.category_id);
      return label ? [{ label, score: score.score, rank: score.rank, isPrimary: score.is_primary }] : [];
    }),
  };
}
