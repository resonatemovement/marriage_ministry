import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTrustedViewAsContext } from "./view-as-context";

export type ViewAsCoupleWorkspaceSummary = {
  caseId: string;
  coupleName: string;
  partners: { id: string; firstName: string; lastName: string }[];
  status: string;
  completed: boolean;
  totalSessions: number;
  currentSession: {
    id: string;
    caseSessionId: string;
    number: number;
    actualSequence: number;
    title: string;
  } | null;
  nextMeeting: { startsAt: string; location: string } | null;
  homeworkRequired: boolean;
  homework: { status: "not_started" | "in_progress" | "submitted" | "reviewed" } | null;
};

type CoupleSummaryRpc = {
  rpc(name: "get_view_as_couple_workspace_summary"): PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/**
 * Read the bounded Couple overview only from the database-verified Couple
 * View As context. The RPC accepts no caller-selected subject or record IDs.
 * This foundation is not mounted in the live workspace until Stage 3C.
 */
export async function getViewAsCoupleWorkspaceSummary(): Promise<ViewAsCoupleWorkspaceSummary | null> {
  const context = await getTrustedViewAsContext();
  if (!context || context.workspace !== "couple") return null;

  const supabase = await createServerSupabaseClient() as unknown as CoupleSummaryRpc;
  const { data, error } = await supabase.rpc("get_view_as_couple_workspace_summary");
  if (error) throw new Error("The Couple Workspace could not be loaded for this View as User session.");
  if (data === null) return null;
  if (!isObject(data)) throw new Error("The Couple Workspace response could not be verified.");

  const partners = Array.isArray(data.partners) ? data.partners : null;
  const decodedPartners = partners?.map((partner) => isObject(partner)
    && isString(partner.id)
    && isString(partner.firstName)
    && isString(partner.lastName)
    ? { id: partner.id, firstName: partner.firstName, lastName: partner.lastName }
    : null);
  const validPartners = decodedPartners?.filter((partner): partner is NonNullable<typeof partner> => partner !== null);
  const rawSession = data.currentSession;
  const currentSession = rawSession === null ? null : isObject(rawSession)
    && isString(rawSession.id)
    && isString(rawSession.caseSessionId)
    && isNumber(rawSession.number)
    && isNumber(rawSession.actualSequence)
    && isString(rawSession.title)
    ? {
        id: rawSession.id,
        caseSessionId: rawSession.caseSessionId,
        number: rawSession.number,
        actualSequence: rawSession.actualSequence,
        title: rawSession.title,
      }
    : undefined;
  const rawMeeting = data.nextMeeting;
  const nextMeeting = rawMeeting === null ? null : isObject(rawMeeting)
    && isString(rawMeeting.startsAt)
    && isString(rawMeeting.location)
    ? { startsAt: rawMeeting.startsAt, location: rawMeeting.location }
    : undefined;
  const rawHomework = data.homework;
  const homeworkStatus = isObject(rawHomework) ? rawHomework.status : null;
  const validHomeworkStatuses = new Set(["not_started", "in_progress", "submitted", "reviewed"]);

  if (
    !isString(data.caseId)
    || !isString(data.coupleName)
    || !decodedPartners
    || decodedPartners.length !== 2
    || !validPartners
    || validPartners.length !== 2
    || !isString(data.status)
    || typeof data.completed !== "boolean"
    || !isNumber(data.totalSessions)
    || currentSession === undefined
    || nextMeeting === undefined
    || typeof data.homeworkRequired !== "boolean"
    || (rawHomework !== null && (!isObject(rawHomework) || !isString(homeworkStatus) || !validHomeworkStatuses.has(homeworkStatus)))
  ) {
    throw new Error("The Couple Workspace response could not be verified.");
  }

  return {
    caseId: data.caseId,
    coupleName: data.coupleName,
    partners: validPartners,
    status: data.status,
    completed: data.completed,
    totalSessions: data.totalSessions,
    currentSession,
    nextMeeting,
    homeworkRequired: data.homeworkRequired,
    homework: rawHomework === null ? null : { status: homeworkStatus as "not_started" | "in_progress" | "submitted" | "reviewed" },
  };
}
