"use server";

import { revalidatePath } from "next/cache";

import { requireSessionBuilderAccess } from "./access";
import type { CounselorMaterialPage, CounselorMaterialState } from "./counselor-material-model";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { userCanManageCounselorMaterial } from "@/features/counseling-sessions/counselor-material-policy";

type CounselorRpcInvoker = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

async function requireCounselorMaterialAdmin(sessionId: string) {
  const { identity } = await requireSessionBuilderAccess(`/session-builder/${sessionId}`);
  if (!userCanManageCounselorMaterial(identity.roles)) {
    throw new Error("Counselor Material is unavailable");
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function parseState(value: unknown): CounselorMaterialState | null {
  const data = record(value);
  if (!data || data.draftId !== null && typeof data.draftId !== "string"
    || data.draftVersionNumber !== null && typeof data.draftVersionNumber !== "number"
    || data.publishedVersionNumber !== null && typeof data.publishedVersionNumber !== "number"
    || !Array.isArray(data.pages) || !Array.isArray(data.publishedPages)) return null;
  function parsePages(values: unknown[]): CounselorMaterialPage[] | null {
    const pages: CounselorMaterialPage[] = [];
    for (const value of values) {
      const page = record(value);
      if (!page || typeof page.id !== "string" || typeof page.title !== "string") return null;
      const richTextContent = record(page.richTextContent);
      if (!richTextContent || richTextContent.type !== "doc" || !Array.isArray(richTextContent.content)) return null;
      pages.push({ id: page.id, title: page.title, richTextContent });
    }
    return pages;
  }
  const pages = parsePages(data.pages);
  const publishedPages = parsePages(data.publishedPages);
  if (!pages || !publishedPages) return null;
  return { draftId: data.draftId as string | null, draftVersionNumber: data.draftVersionNumber as number | null,
    publishedVersionNumber: data.publishedVersionNumber as number | null, pages, publishedPages };
}

export async function getCounselorMaterialDraft(sessionId: string): Promise<CounselorMaterialState> {
  await requireCounselorMaterialAdmin(sessionId);
  const supabase = await createServerSupabaseClient();
  const invoke = supabase.rpc.bind(supabase) as unknown as CounselorRpcInvoker;
  const { data, error } = await invoke("get_counselor_material_draft", { target_session_id: sessionId });
  if (error) {
    console.error("Counselor Material draft query failed.", { sessionId });
    throw new Error("Counselor Material is unavailable");
  }
  const state = parseState(data);
  if (!state) throw new Error("Counselor Material is unavailable");
  return state;
}

export async function saveCounselorMaterialDraft(sessionId: string, expectedDraftId: string | null, pages: CounselorMaterialPage[], publish: boolean): Promise<
  { state: CounselorMaterialState } | { error: string; errorKind: "validation" | "operation" }
> {
  await requireCounselorMaterialAdmin(sessionId);
  const supabase = await createServerSupabaseClient();
  const invoke = supabase.rpc.bind(supabase) as unknown as CounselorRpcInvoker;
  const { data, error } = await invoke("save_counselor_material_draft", {
    target_session_id: sessionId,
    target_expected_draft_id: expectedDraftId,
    target_pages: pages.map(({ id, title, richTextContent }) => ({ id, title, richTextContent })),
    publish_draft: publish,
  });
  if (error) {
    const message = record(error)?.message;
    const expectedErrors = new Set([
      "Every published Counselor Material page needs a title and content",
      "Each Counselor Material page must have a valid title and Rich Text document",
      "Counselor Material pages must be a valid list",
      "Counselor Material page IDs must be unique",
      "Counselor Material Draft changed. Reload before saving.",
      "Counselor Material has no unpublished changes.",
    ]);
    if (typeof message === "string" && expectedErrors.has(message)) return { error: message, errorKind: "validation" };
    console.error("Counselor Material save failed.", { sessionId, publish, code: record(error)?.code });
    return { error: publish ? "Counselor Material could not be published. Please try again." : "Counselor Material could not be saved. Please try again.", errorKind: "operation" };
  }
  const state = parseState(data);
  if (!state) return { error: "The save result could not be confirmed. Reload to check the latest state.", errorKind: "operation" };
  revalidatePath(`/session-builder/${sessionId}`);
  revalidatePath("/session-builder");
  return { state };
}
