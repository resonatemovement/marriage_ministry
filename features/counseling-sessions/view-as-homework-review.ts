import "server-only";

import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { getCounselorCaseScope, getCurrentCoachCaseScope } from "./workspace-queries";
import { getImpersonatedCampusLeadCaseAccess } from "./view-as-scope";
import type { SubmittedHomeworkReview, SubmittedHomeworkQuestion, SubmittedHomeworkPage } from "./submitted-homework-review";

type Row = Record<string, unknown>;
type QueryResult = { data: unknown; error: { code?: string; message?: string } | null };

const row = (value: unknown): Row | null => value && typeof value === "object" && !Array.isArray(value) ? value as Row : null;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.flatMap((item) => { const parsed = row(item); return parsed ? [parsed] : []; }) : [];
const string = (value: unknown, key: string) => typeof row(value)?.[key] === "string" ? row(value)![key] as string : null;
const number = (value: unknown, key: string) => typeof row(value)?.[key] === "number" ? row(value)![key] as number : null;

async function execute(query: unknown): Promise<QueryResult> {
  return await (query as PromiseLike<QueryResult>);
}

function reviewError(label: string, result: QueryResult): never {
  console.error("View as staff Homework review query failed.", { label, code: result.error?.code });
  throw new Error("Submitted Homework is unavailable");
}

function parsePages(value: unknown): SubmittedHomeworkPage[] {
  const pages = rows(value).flatMap((page) => {
    const id = string(page, "id");
    const title = string(page, "title");
    const position = number(page, "position");
    return id && title && position !== null ? [{ id, title, position }] : [];
  });
  return pages.length ? pages : [{ id: "00000000-0000-4000-8000-000000000001", title: "Page 1", position: 0 }];
}

function parseQuestion(block: Row, answer: Row | undefined, pages: SubmittedHomeworkPage[]): SubmittedHomeworkQuestion | null {
  const blockId = string(block, "id");
  const type = string(block, "block_type");
  const position = number(block, "position");
  if (!blockId || position === null || !["long_answer", "checkbox_question", "radio_question"].includes(type ?? "")) return null;
  const pageId = string(block, "page_id") ?? pages[0]!.id;
  return {
    blockId,
    type: type as SubmittedHomeworkQuestion["type"],
    position,
    title: typeof block.title === "string" ? block.title : null,
    content: (block.rich_text_content ?? null) as SubmittedHomeworkQuestion["content"],
    choices: (block.question_choices ?? null) as SubmittedHomeworkQuestion["choices"],
    isRequired: block.is_required === true,
    description: typeof block.description === "string" ? block.description : null,
    answerText: typeof answer?.answer_text === "string" ? answer.answer_text : null,
    answerValue: (answer?.answer_value ?? null) as SubmittedHomeworkQuestion["answerValue"],
    pageId,
    pageTitle: pages.find((page) => page.id === pageId)?.title ?? pages[0]!.title,
  };
}

/** Loads submitted answers for a validated direct-care Case during View as User. */
export async function getViewAsCounselorSubmittedHomeworkReview(progressId: string, caseId: string): Promise<SubmittedHomeworkReview | null> {
  const request = await getRequestIdentity();
  if (!request?.isImpersonating) return null;
  const isCampusLead = request.effectiveIdentity.roles.includes("campus_lead");
  const isCoach = request.effectiveIdentity.roles.includes("coach");
  const isCounselor = request.effectiveIdentity.roles.includes("counselor");
  if (!isCampusLead && !isCoach && !isCounselor) return null;

  let directTeamId: string | null = null;
  if (isCampusLead) {
    const access = await getImpersonatedCampusLeadCaseAccess(caseId);
    if (access?.kind !== "direct") return null;
    directTeamId = access.teamId;
  } else {
    const scope = isCoach ? await getCurrentCoachCaseScope() : await getCounselorCaseScope(request.effectiveIdentity.id);
    if (!scope.caseIds.includes(caseId)) return null;
  }

  const supabase = createServiceRoleSupabaseClient();
  const progressResult = await execute(supabase.from("homework_participant_progress")
    .select("*").eq("id", progressId).in("status", ["submitted", "reviewed"]).not("submitted_at", "is", "null").maybeSingle());
  if (progressResult.error) reviewError("progress", progressResult);
  const progress = row(progressResult.data);
  if (!progress) return null;

  const assignmentResult = await execute(supabase.from("homework_assignment_revisions")
    .select("*").eq("id", string(progress, "assignment_revision_id") ?? "").maybeSingle());
  if (assignmentResult.error) reviewError("revision", assignmentResult);
  const revision = row(assignmentResult.data);
  if (!revision) return null;

  const homeworkAssignmentResult = await execute(supabase.from("homework_assignments")
    .select("*").eq("id", string(revision, "homework_assignment_id") ?? "").eq("counseling_case_id", caseId).maybeSingle());
  if (homeworkAssignmentResult.error) reviewError("assignment", homeworkAssignmentResult);
  const assignment = row(homeworkAssignmentResult.data);
  if (!assignment) return null;

  const counselorAssignmentResult = await execute(supabase.from("case_assignments")
    .select("assigned_group_id").eq("counseling_case_id", caseId).eq("assignment_type", "counselor").is("ended_at", null).maybeSingle());
  if (counselorAssignmentResult.error) reviewError("case assignment", counselorAssignmentResult);
  const counselorAssignment = row(counselorAssignmentResult.data);
  const assignedGroupId = string(counselorAssignment, "assigned_group_id");
  if (!assignedGroupId || (isCampusLead && assignedGroupId !== directTeamId)) return null;

  const teamQuery = supabase.from("groups").select("id,group_type,active").eq("id", assignedGroupId).eq("active", true);
  const teamResult = await execute(isCampusLead
    ? teamQuery.eq("group_type", "campus_lead_team").maybeSingle()
    : isCoach
      ? teamQuery.in("group_type", ["coach_team", "counselor_team"]).maybeSingle()
      : teamQuery.eq("group_type", "counselor_team").maybeSingle());
  if (teamResult.error) reviewError("counselor team", teamResult);
  if (!teamResult.data) return null;

  const revisionId = string(revision, "id");
  const versionId = string(revision, "homework_version_id");
  if (!revisionId || !versionId) return null;
  const caseSessionResult = await execute(supabase.from("case_sessions").select("*").eq("homework_assignment_revision_id", revisionId).eq("counseling_case_id", caseId).maybeSingle());
  if (caseSessionResult.error) reviewError("case session", caseSessionResult);
  const caseSession = row(caseSessionResult.data);
  const sessionId = string(caseSession, "session_id");
  if (!caseSession || !sessionId) return null;
  const [sessionResult, versionResult, blocksResult, answersResult] = await Promise.all([
    execute(supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle()),
    execute(supabase.from("homework_versions").select("*").eq("id", versionId).maybeSingle()),
    execute(supabase.from("homework_version_blocks").select("*").eq("homework_version_id", versionId).in("block_type", ["long_answer", "checkbox_question", "radio_question"]).order("position")),
    execute(supabase.from("homework_answers").select("*").eq("participant_progress_id", progressId)),
  ]);
  if (sessionResult.error) reviewError("session", sessionResult);
  if (versionResult.error) reviewError("version", versionResult);
  if (blocksResult.error) reviewError("blocks", blocksResult);
  if (answersResult.error) reviewError("answers", answersResult);

  const session = row(sessionResult.data);
  const version = row(versionResult.data);
  const sessionTitle = string(caseSession, "title") ?? string(session, "title");
  const sessionSequence = number(caseSession, "template_sequence_number");
  const submittedAt = string(progress, "submitted_at");
  if (!caseSession || !sessionTitle || sessionSequence === null || !submittedAt || !version) return null;

  const pages = parsePages(version.page_manifest);
  const answerByBlockId = new Map(rows(answersResult.data).map((answer) => [string(answer, "homework_version_block_id"), answer]));
  const questions = rows(blocksResult.data)
    .sort((left, right) => (number(left, "position") ?? 0) - (number(right, "position") ?? 0))
    .flatMap((block) => { const question = parseQuestion(block, answerByBlockId.get(string(block, "id") ?? ""), pages); return question ? [question] : []; });

  return {
    progressId,
    caseId,
    profileId: string(progress, "profile_id") ?? "",
    submittedAt,
    sessionTitle,
    sessionSequence,
    pages,
    questions,
  };
}
