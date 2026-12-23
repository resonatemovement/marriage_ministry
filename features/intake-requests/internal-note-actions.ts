"use server";

import { revalidatePath } from "next/cache";

import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

import { getIntakeInternalNotePage } from "./internal-note-queries";
import type { IntakeInternalNoteCursor } from "./internal-notes-model";

type NoteRpcResult = { data: unknown; error: { code?: string; message?: string } | null };
type NoteRpcClient = {
  rpc(name: "create_intake_note", args: { target_request_id: string; target_body: string; target_submission_id: string }): Promise<NoteRpcResult>;
  rpc(name: "update_intake_note", args: { target_note_id: string; target_body: string; target_expected_updated_at: string }): Promise<NoteRpcResult>;
  rpc(name: "delete_intake_note", args: { target_note_id: string }): Promise<NoteRpcResult>;
};
type ActionResult = { success: true } | { error: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorMessage(message?: string) {
  if (message?.includes("changed after you opened it")) return "This note changed after you opened it. Your draft is preserved; refresh the note before saving again.";
  if (message?.includes("between 1 and 10000 characters")) return "Enter an internal note between 1 and 10000 characters.";
  if (message?.includes("Not authorized") || message?.includes("unavailable")) return "This Intake note is no longer available to you.";
  return "Unable to save the Intake note. Please try again.";
}

async function authorizeWrite(requestId: string) {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return writeBlock;
  if (!uuid.test(requestId)) return "This Intake Request is no longer available.";
  return null;
}

function revalidate(requestId: string) {
  revalidatePath("/intake-requests");
  revalidatePath(`/intake-requests/${requestId}`);
}

export async function loadMoreIntakeInternalNotes(
  requestId: string,
  cursor: IntakeInternalNoteCursor,
) {
  await requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests");
  if (!uuid.test(requestId) || !uuid.test(cursor.noteId) || !cursor.createdAt) return { error: "This Intake note page is unavailable." } as const;
  const page = await getIntakeInternalNotePage(requestId, { cursor, limit: 10 });
  return page ? { success: true as const, page } : { error: "Unable to load more Intake notes." } as const;
}

export async function createIntakeInternalNote(requestId: string, body: string, submissionId: string): Promise<ActionResult> {
  const blocked = await authorizeWrite(requestId);
  if (blocked) return { error: blocked };
  if (!uuid.test(submissionId)) return { error: "This note submission is unavailable. Close the editor and try again." };
  const supabase = (await createServerSupabaseClient()) as unknown as NoteRpcClient;
  const { error } = await supabase.rpc("create_intake_note", {
    target_request_id: requestId,
    target_body: body,
    target_submission_id: submissionId,
  });
  if (error) return { error: errorMessage(error.message) };
  revalidate(requestId);
  return { success: true };
}

export async function updateIntakeInternalNote(
  requestId: string,
  noteId: string,
  body: string,
  expectedUpdatedAt: string,
): Promise<ActionResult> {
  const blocked = await authorizeWrite(requestId);
  if (blocked) return { error: blocked };
  if (!uuid.test(noteId) || !expectedUpdatedAt) return { error: "This note is no longer available. Refresh and try again." };
  const supabase = (await createServerSupabaseClient()) as unknown as NoteRpcClient;
  const { error } = await supabase.rpc("update_intake_note", {
    target_note_id: noteId,
    target_body: body,
    target_expected_updated_at: expectedUpdatedAt,
  });
  if (error) return { error: errorMessage(error.message) };
  revalidate(requestId);
  return { success: true };
}

export async function deleteIntakeInternalNote(requestId: string, noteId: string): Promise<ActionResult> {
  const blocked = await authorizeWrite(requestId);
  if (blocked) return { error: blocked };
  if (!uuid.test(noteId)) return { error: "This note is no longer available." };
  const supabase = (await createServerSupabaseClient()) as unknown as NoteRpcClient;
  const { error } = await supabase.rpc("delete_intake_note", { target_note_id: noteId });
  if (error) return { error: errorMessage(error.message) };
  revalidate(requestId);
  return { success: true };
}
