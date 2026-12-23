import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";

import type {
  IntakeInternalNote,
  IntakeInternalNoteCursor,
  IntakeInternalNotePage,
  IntakeNoteRole,
} from "./internal-notes-model";

type RpcClient = {
  rpc(name: "get_intake_notes", args: {
    target_request_id: string;
    target_before_created_at: string | null;
    target_before_note_id: string | null;
    target_page_size: number;
  }): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function string(value: unknown) {
  return typeof value === "string" ? value : "";
}

function noteRole(value: unknown): IntakeNoteRole | null {
  return value === "super_admin" || value === "admin" || value === "campus_lead" ? value : null;
}

function note(value: unknown): Omit<IntakeInternalNote, "authorPhotoUrl"> | null {
  const row = object(value);
  const role = noteRole(row.author_role);
  const id = string(row.id);
  if (!id || !role) return null;
  return {
    id,
    body: string(row.body),
    authorProfileId: string(row.author_profile_id),
    authorName: string(row.author_name),
    authorRole: role,
    createdAt: string(row.created_at),
    updatedAt: string(row.updated_at),
    editedAt: typeof row.edited_at === "string" ? row.edited_at : null,
    canEdit: row.can_edit === true,
    canDelete: row.can_delete === true,
  };
}

export async function getIntakeInternalNotePage(
  requestId: string,
  options: { cursor?: IntakeInternalNoteCursor | null; limit?: number } = {},
): Promise<IntakeInternalNotePage | null> {
  const supabase = (await createServerSupabaseClient()) as unknown as RpcClient;
  const limit = Math.max(1, Math.min(options.limit ?? 10, 10));
  const { data, error } = await supabase.rpc("get_intake_notes", {
    target_request_id: requestId,
    target_before_created_at: options.cursor?.createdAt ?? null,
    target_before_note_id: options.cursor?.noteId ?? null,
    target_page_size: limit,
  });
  if (error) {
    console.error("Intake internal notes could not be loaded.", `code=${error.code ?? "unknown"}`);
    return null;
  }

  const result = object(data);
  const rows = Array.isArray(result.notes) ? result.notes : [];
  const notes = (await Promise.all(rows.map(async (row) => {
    const value = note(row);
    if (!value) return null;
    const photoPath = string(object(row).author_photo_path) || null;
    return { ...value, authorPhotoUrl: await getProfilePhotoUrl(photoPath) };
  }))).filter((value): value is IntakeInternalNote => value !== null);
  const lastNote = notes.at(-1);
  const noteCount = Number(result.note_count);

  return {
    notes,
    noteCount: Number.isSafeInteger(noteCount) && noteCount >= 0 ? noteCount : notes.length,
    hasMore: result.has_more === true,
    cursor: result.has_more === true && lastNote ? { createdAt: lastNote.createdAt, noteId: lastNote.id } : null,
  };
}
