import "server-only";

import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { coupleDisplayName } from "@/features/people/types";
import { orderCouplePartners } from "@/features/people/partner-order";
import type { StagedMaterialBlock } from "@/features/session-builder/editor-model";
import { participantHomeworkTitle, type HomeworkProgressStatus } from "@/features/homework/presentation";
import { homeworkAnswerChoicesFromJson, type HomeworkAnswerChoice } from "@/features/homework/selection-question";
import { groupSideBySideRows, sideBySideAnswerRows } from "@/features/homework/side-by-side-response";
import { getCurrentCoupleCounselor } from "@/features/counseling-contacts/queries";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResourceCategory } from "@/features/resource-library/policy";
import type { Database, Json } from "@/types/database.generated";
import type { ParticipantHomework, ParticipantHomeworkAnswer } from "./homework-participant";
import { CoupleAssessmentAuthorizationError, getCoupleAssessmentSummaries, type CoupleAssessmentSummary } from "@/features/assessments/couple-queries";
import { getCoupleReadContext } from "./read-context";
import { nextUpcomingMeeting } from "@/features/counseling-sessions/meeting-selection";

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value as Row[] : [];
const string = (row: Row | null | undefined, key: string) => typeof row?.[key] === "string" ? row[key] : null;

export type CoupleWorkspaceData = {
  caseId: string;
  coupleName: string;
  partners: { id: string; name: string; photoUrl: string | null; gender?: "male" | "female" | null }[];
  status: string;
  completed: boolean;
  team: { counselor: { caseId: string; id: string; name: string } | null };
  totalSessions: number;
  currentSession: { id: string; caseSessionId: string; number: number; actualSequence: number; title: string } | null;
  initialMeeting: Meeting | null;
  nextMeeting: Meeting | null;
  homeworkRequired: boolean;
  homeworkRevisionId: string | null;
  homework: { status: HomeworkProgressStatus } | null;
  assessments: CoupleAssessmentSummary[];
  assessmentsUnavailable?: boolean;
};
export type Meeting = { startsAt: string; location: string };

export type CoupleSessionViewData = {
  id: string;
  caseId: string;
  number: number;
  title: string;
  status: "active" | "completed";
  caseCompleted: boolean;
  materials: StagedMaterialBlock[];
  homeworkRequired: boolean;
  homeworkRevisionId: string | null;
  homework: ParticipantHomework | null;
};

export type CoupleSessionReviewData = {
  sessions: { id: string; actualSequence: number; number: number; title: string; status: "active" | "completed" }[];
};

export async function getCoupleWorkspaceData(authenticatedProfileId: string): Promise<CoupleWorkspaceData | null> {
  const context = await getCoupleReadContext(authenticatedProfileId);
  if (!context) return null;
  const { client: supabase, caseId } = context;

  const [caseResult, meetingsResult, caseSessionResult, counselor, publishedSessions] = await Promise.all([
    supabase.from("counseling_cases").select("id,status,closed_at,couple:groups!counseling_cases_couple_group_id_fkey(name,group_members(ended_at,profile:profiles(id,first_name,last_name,gender,email,photo_path)))").eq("id", caseId).maybeSingle(),
    supabase.from("case_session_meetings").select("case_session_id,session_id,starts_at,location,completed_at,cancelled_at,created_at").eq("counseling_case_id", caseId).order("created_at"),
    supabase.from("case_sessions").select("id,session_id,actual_sequence,template_sequence_number,title,status,homework_assignment_revision_id").eq("counseling_case_id", caseId).eq("status", "active").maybeSingle(),
    getCurrentCoupleCounselor(caseId, supabase),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("status", "published"),
  ]);
  for (const [label, error] of [["caseResult", caseResult.error], ["meetingsResult", meetingsResult.error], ["caseSessionResult", caseSessionResult.error]] as const) {
    if (error) console.error(`[Couple Workspace] Query failure: ${label}`, { message: error.message, code: error.code, details: error.details, hint: error.hint });
  }
  if (caseResult.error || meetingsResult.error || caseSessionResult.error || publishedSessions.error || !caseResult.data) throw new Error("Couple Workspace is unavailable");

  const counselingCase = caseResult.data as unknown as Row;
  const couple = counselingCase.couple as Row | null;
  const members = rows(couple?.group_members).filter((member) => member.ended_at === null);
  const partnerRows = members.flatMap((member) => {
    const profile = member.profile as Row | null;
    const id = string(profile, "id");
    if (!id) return [];
    const name = [string(profile, "first_name"), string(profile, "last_name")].filter(Boolean).join(" ") || string(profile, "email") || "Partner";
    return [{ id, name, photoPath: string(profile, "photo_path"), gender: string(profile, "gender") as "male" | "female" | null }];
  });
  const partners = await Promise.all(orderCouplePartners(partnerRows).map(async (partner) => ({ id: partner.id, name: partner.name, gender: partner.gender, photoUrl: await getProfilePhotoUrl(partner.photoPath) })));
  const coupleName = coupleDisplayName(string(couple, "name"), members.map((member) => {
    const profile = member.profile as Row | null;
    return { firstName: string(profile, "first_name"), lastName: string(profile, "last_name"), email: string(profile, "email"), gender: string(profile, "gender") as "male" | "female" | null };
  }), []);
  const meetingRows = (meetingsResult.data ?? []) as unknown as { case_session_id: string | null; session_id: string | null; starts_at: string; location: string; completed_at: string | null; cancelled_at: string | null; created_at: string }[];
  const meetings = meetingRows.map((item) => ({ caseSessionId: item.case_session_id, sessionId: item.session_id, startsAt: item.starts_at, location: item.location, completedAt: item.completed_at, cancelledAt: item.cancelled_at, createdAt: item.created_at }));
  const normalMeetings = meetings.filter((meeting) => meeting.sessionId !== null);
  const activeCaseSession = caseSessionResult.data as unknown as Row | null;
  const currentMeetings = activeCaseSession ? normalMeetings.filter((meeting) => meeting.caseSessionId === string(activeCaseSession, "id")) : meetings.filter((meeting) => meeting.sessionId === null);
  const initialMeeting = [...meetings].filter((meeting) => meeting.sessionId === null).sort((left, right) => left.createdAt.localeCompare(right.createdAt)).at(-1) ?? null;
  const upcomingMeeting = nextUpcomingMeeting(currentMeetings);
  const currentSession = activeCaseSession ? { id: string(activeCaseSession, "session_id")!, caseSessionId: string(activeCaseSession, "id")!, number: Number(activeCaseSession.template_sequence_number), actualSequence: Number(activeCaseSession.actual_sequence), title: string(activeCaseSession, "title")! } : null;
  const homeworkRevisionId = string(activeCaseSession, "homework_assignment_revision_id");
  const homeworkStatusResult = homeworkRevisionId ? await supabase.from("homework_participant_progress").select("status").eq("assignment_revision_id", homeworkRevisionId).eq("profile_id", authenticatedProfileId).maybeSingle() : null;
  if (homeworkStatusResult?.error) {
    console.error("[Couple Workspace] Query failure: homeworkStatusResult", { message: homeworkStatusResult.error.message, code: homeworkStatusResult.error.code, details: homeworkStatusResult.error.details, hint: homeworkStatusResult.error.hint });
    throw new Error("Couple Workspace is unavailable");
  }
  let assessments: CoupleAssessmentSummary[] = [];
  let assessmentsUnavailable = false;
  try {
    assessments = await getCoupleAssessmentSummaries(caseId, authenticatedProfileId);
  } catch (error) {
    if (!context.isImpersonating || !(error instanceof CoupleAssessmentAuthorizationError)) throw error;
    assessmentsUnavailable = true;
    console.error("[Couple Workspace] Impersonated assessment reads are unavailable", "reason=authorization");
  }
  return {
    caseId,
    coupleName,
    partners,
    status: string(counselingCase, "status") ?? "active",
    completed: string(counselingCase, "status") === "finished",
    team: { counselor: counselor ? { caseId: counselor.caseId, id: counselor.id, name: counselor.name } : null },
    totalSessions: publishedSessions.count ?? 0,
    currentSession,
    homeworkRequired: Boolean(homeworkRevisionId),
    homeworkRevisionId,
    initialMeeting: initialMeeting ? { startsAt: initialMeeting.startsAt, location: initialMeeting.location } : null,
    nextMeeting: upcomingMeeting ? { startsAt: upcomingMeeting.startsAt, location: upcomingMeeting.location } : null,
    homework: homeworkStatusResult?.data?.status ? { status: homeworkStatusResult.data.status as HomeworkProgressStatus } : null,
    assessments,
    assessmentsUnavailable,
  };
}

export async function getCompletedCoupleSessionReview(authenticatedProfileId: string): Promise<CoupleSessionReviewData | null> {
  const context = await getCoupleReadContext(authenticatedProfileId);
  if (!context) return null;
  const { client: supabase, caseId } = context;

  const [{ data: counselingCase, error: caseError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase.from("counseling_cases").select("id,status,closed_at").eq("id", caseId).maybeSingle(),
    supabase.from("case_sessions").select("id,actual_sequence,template_sequence_number,title,status").eq("counseling_case_id", caseId).order("actual_sequence"),
  ]);
  if (caseError || sessionsError) throw new Error("Session history is unavailable.");
  if (!counselingCase || counselingCase.status !== "finished" || !counselingCase.closed_at) return null;

  return {
    sessions: (sessions ?? []).flatMap((session) => session.status === "active" || session.status === "completed" ? [{
      id: session.id,
      actualSequence: session.actual_sequence,
      number: session.template_sequence_number,
      title: session.title,
      status: session.status,
    }] : []),
  };
}

export async function getCoupleSessionViewData(authenticatedProfileId: string, caseSessionId: string): Promise<CoupleSessionViewData | null> {
  const context = await getCoupleReadContext(authenticatedProfileId);
  if (!context) return null;
  const { client: supabase, caseId } = context;
  const { data: session, error: sessionError } = await supabase.from("case_sessions")
    .select("id,counseling_case_id,session_id,actual_sequence,template_sequence_number,title,status,homework_assignment_revision_id,case_session_material_blocks(*)")
    .eq("id", caseSessionId).eq("counseling_case_id", caseId).in("status", ["active", "completed"]).maybeSingle();
  if (sessionError) throw new Error("Session is unavailable.");
  if (!session) return null;

  const sessionRow = session as unknown as Row;
  const materialRows = rows(sessionRow.case_session_material_blocks).sort((a, b) => Number(a.position) - Number(b.position));
  const materials = await Promise.all(materialRows.map(async (block): Promise<StagedMaterialBlock> => {
    const resourceId = string(block, "resource_id");
    const versionId = string(block, "resource_version_id");
    let resource: StagedMaterialBlock["resource"] = null;
    if (resourceId && versionId) {
      const { data: version, error: versionError } = await supabase.from("resource_versions").select("id,original_filename,mime_type,size_bytes,created_at,storage_path").eq("resource_id", resourceId).eq("id", versionId).maybeSingle();
      if (versionError || !version) throw new Error("Released Session Resource is unavailable.");
      const access = await supabase.storage.from("resource-library").createSignedUrl(version.storage_path, 300);
      if (access.error || !access.data) throw new Error("Released Session Resource is unavailable.");
      resource = {
        id: resourceId,
        title: string(block, "title") ?? "Resource",
        description: string(block, "description"),
        category: string(block, "resource_category") as ResourceCategory,
        archivedAt: null,
        createdAt: "",
        updatedAt: "",
        canManage: false,
        currentVersion: { originalFilename: version.original_filename, mimeType: version.mime_type, sizeBytes: version.size_bytes, uploadedAt: version.created_at },
        previewUrl: access.data.signedUrl,
      };
    }
    return {
      key: string(block, "id")!,
      persistedId: string(block, "id"),
      blockType: string(block, "block_type") as StagedMaterialBlock["blockType"],
      title: string(block, "title") ?? "",
      richTextContent: block.rich_text_content as Record<string, unknown> | null,
      url: string(block, "url") ?? "",
      description: string(block, "description") ?? "",
      resourceId,
      resourceVersionId: versionId,
      resourceCategory: string(block, "resource_category") as ResourceCategory | null,
      resource,
    };
  }));
  const homeworkRevisionId = string(sessionRow, "homework_assignment_revision_id");
  const homework = homeworkRevisionId ? await loadParticipantHomework(supabase, authenticatedProfileId, homeworkRevisionId, participantHomeworkTitle(string(sessionRow, "title")!)) : null;
  const status = string(sessionRow, "status");
  if (status !== "active" && status !== "completed") return null;
  const { data: counselingCase, error: caseError } = await supabase.from("counseling_cases")
    .select("status,closed_at")
    .eq("id", string(sessionRow, "counseling_case_id")!)
    .maybeSingle();
  if (caseError) throw new Error("Session is unavailable.");
  return {
    id: string(sessionRow, "id")!,
    caseId: string(sessionRow, "counseling_case_id")!,
    number: Number(sessionRow.template_sequence_number),
    title: string(sessionRow, "title")!,
    status,
    caseCompleted: counselingCase?.status === "finished" && counselingCase.closed_at !== null,
    materials,
    homeworkRequired: Boolean(homeworkRevisionId),
    homeworkRevisionId,
    homework,
  };
}

async function loadParticipantHomework(supabase: SupabaseClient<Database>, authenticatedProfileId: string, revisionId: string, title: string): Promise<ParticipantHomework | null> {
  const { data: revision, error: revisionError } = await supabase.from("homework_assignment_revisions").select("id,homework_version_id").eq("id", revisionId).maybeSingle();
  if (revisionError || !revision) return null;
  const [{ data: progress, error: progressError }, { data: content, error: contentError }, { data: version, error: versionError }] = await Promise.all([
    supabase.from("homework_participant_progress").select("id,status").eq("assignment_revision_id", revision.id).eq("profile_id", authenticatedProfileId).maybeSingle(),
    supabase.from("homework_version_blocks").select("*").eq("homework_version_id", revision.homework_version_id).order("position"),
    supabase.from("homework_versions").select("*").eq("id", revision.homework_version_id).maybeSingle(),
  ]);
  if (progressError || contentError || versionError) throw new Error("Homework is unavailable.");
  if (!progress || !content?.length) return null;
  const { data: answers, error: answersError } = await supabase.from("homework_answers").select("homework_version_block_id,answer_text,answer_value").eq("participant_progress_id", progress.id);
  if (answersError) throw new Error("Homework responses are unavailable.");
  const answerMap = new Map((answers ?? []).map((answer) => [answer.homework_version_block_id, answer]));
  const rows = content.map((block) => {
    const questionChoices = homeworkAnswerChoicesFromJson(block.question_choices);
    return {
      id: block.id,
      type: block.block_type,
      position: block.position,
      title: block.title,
      content: block.rich_text_content,
      url: block.url,
      description: block.description,
      answer: participantAnswerFromRow(block.block_type, answerMap.get(block.id), questionChoices),
      questionChoices,
      isRequired: block.is_required,
      pageId: (block as unknown as { page_id?: string | null }).page_id ?? "00000000-0000-4000-8000-000000000001",
    };
  });
  const groupedBlocks = groupSideBySideRows(rows).map((group) => group.kind === "pair" ? {
    id: group.config.groupId,
    type: "side_by_side_response",
    title: null,
    content: null,
    url: null,
    description: group.config.instructions,
    answer: "",
    questionChoices: [],
    isRequired: group.config.bothRequired,
    sideBySideConfig: group.config,
    sideBySideResponseIds: { left: group.left.id, right: group.right.id },
    sideBySideRows: sideBySideAnswerRows(
      typeof group.left.answer === "string" ? group.left.answer : "",
      typeof group.right.answer === "string" ? group.right.answer : "",
      group.config.groupId,
    ),
    pageId: group.left.pageId,
  } : { ...group.row, sideBySideConfig: null, sideBySideResponseIds: null });
  const savedPages = (version as unknown as { page_manifest?: unknown } | null)?.page_manifest;
  const pages = Array.isArray(savedPages) ? savedPages.flatMap((page) => page && typeof page === "object" && !Array.isArray(page)
    && typeof page.id === "string" && typeof page.title === "string" && typeof page.position === "number"
    ? [{ id: page.id, title: page.title, position: page.position }] : []) : [];
  return {
    title,
    status: progress.status,
    progressId: progress.id,
    revisionId: revision.id,
    blocks: groupedBlocks,
    pages,
  };
}

function participantAnswerFromRow(
  blockType: string,
  answer: { answer_text: string; answer_value: Json | null } | undefined,
  questionChoices: HomeworkAnswerChoice[],
): ParticipantHomeworkAnswer {
  if (blockType === "long_answer") return answer?.answer_text ?? "";
  const validChoiceIds = new Set(questionChoices.map((choice) => choice.id));
  if (blockType === "radio_question") {
    return typeof answer?.answer_value === "string" && validChoiceIds.has(answer.answer_value) ? answer.answer_value : "";
  }
  if (blockType === "checkbox_question") {
    if (!Array.isArray(answer?.answer_value)) return [];
    return [...new Set(answer.answer_value.filter((choiceId): choiceId is string => typeof choiceId === "string" && validChoiceIds.has(choiceId)))];
  }
  return "";
}

export async function getCurrentParticipantHomework(authenticatedProfileId: string): Promise<ParticipantHomework | null> {
  const context = await getCoupleReadContext(authenticatedProfileId);
  if (!context) return null;
  const { client: supabase, caseId } = context;
  const { data: counselingCase, error: caseError } = await supabase.from("counseling_cases").select("status,closed_at").eq("id", caseId).maybeSingle();
  if (caseError) throw new Error("Homework is unavailable.");
  if (!counselingCase || counselingCase.closed_at || ["finished", "inactive"].includes(counselingCase.status)) return null;
  const { data: session, error: sessionError } = await supabase.from("case_sessions").select("id,title,status,homework_assignment_revision_id").eq("counseling_case_id", caseId).eq("status", "active").maybeSingle();
  if (sessionError) throw new Error("Homework is unavailable.");
  if (!session) return null;
  if (!session.homework_assignment_revision_id) return null;
  return loadParticipantHomework(supabase, authenticatedProfileId, session.homework_assignment_revision_id, participantHomeworkTitle(session.title));
}
