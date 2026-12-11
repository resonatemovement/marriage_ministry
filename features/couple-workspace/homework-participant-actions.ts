"use server";

import { revalidatePath } from "next/cache";

import type { HomeworkResponseValue } from "@/features/homework/selection-question";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";

export type ParticipantHomeworkIntent = "save" | "submit";
type ParticipantHomeworkActionInput = {
  progressId: string;
  answers: Record<string, HomeworkResponseValue>;
  intent: ParticipantHomeworkIntent;
};
type ParticipantHomeworkActionResult = {
  success: boolean;
  error: string | null;
  fieldErrors: Record<string, string>;
  status: "not_started" | "in_progress" | "submitted" | "reviewed" | null;
};

export async function persistParticipantHomework(input: ParticipantHomeworkActionInput): Promise<ParticipantHomeworkActionResult> {
  const progressId = input.progressId.trim();
  const answersAreValid = input.answers && typeof input.answers === "object"
    && !Array.isArray(input.answers)
    && Object.entries(input.answers).every(([blockId, answer]) => blockId.trim()
      && (typeof answer === "string"
        || (Array.isArray(answer)
          && answer.every((choiceId) => typeof choiceId === "string" && choiceId.length > 0)
          && new Set(answer).size === answer.length)));
  if (!progressId || !answersAreValid || !["save", "submit"].includes(input.intent)) {
    return { success: false, error: "Homework assignment is unavailable.", fieldErrors: {}, status: null };
  }

  const viewAsBlockMessage = await viewAsWriteBlockMessage();
  if (viewAsBlockMessage) {
    return { success: false, error: viewAsBlockMessage, fieldErrors: {}, status: null };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("persist_participant_homework", {
    target_progress_id: progressId,
    target_answers: input.answers,
    target_intent: input.intent,
  });
  if (error) {
    const readOnly = error.message.includes("read-only");
    const incomplete = error.message.includes("meaningful answer") || error.message.includes("required Side-by-Side response pair");
    return {
      success: false,
      error: readOnly ? "Submitted Homework is read-only." : incomplete ? "Please complete each required response before submitting." : input.intent === "save" ? "Your draft could not be saved." : "Homework could not be submitted.",
      fieldErrors: {},
      status: null,
    };
  }
  if (!["not_started", "in_progress", "submitted", "reviewed"].includes(data)) {
    return { success: false, error: input.intent === "save" ? "Your draft could not be saved." : "Homework could not be submitted.", fieldErrors: {}, status: null };
  }
  revalidatePath("/workspace/homework");
  revalidatePath("/workspace/sessions/[caseSessionId]", "page");
  revalidatePath("/workspace");
  return { success: true, error: null, fieldErrors: {}, status: data };
}
