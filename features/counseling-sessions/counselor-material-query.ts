import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CounselorMaterialPage } from "@/features/session-builder/counselor-material-model";
import { isCaseSessionInImpersonatedCounselorScope } from "./view-as-scope";

type RpcInvoker = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export async function getCaseSessionCounselorMaterialSnapshot(caseSessionId: string): Promise<{ sourceVersionId: string; capturedAt: string; pages: CounselorMaterialPage[] } | null> {
  if (!await isCaseSessionInImpersonatedCounselorScope(caseSessionId)) return null;
  const supabase = await createServerSupabaseClient();
  const invoke = supabase.rpc.bind(supabase) as unknown as RpcInvoker;
  const { data, error } = await invoke("get_case_session_counselor_material_snapshot", { target_case_session_id: caseSessionId });
  if (error) {
    console.error("Counselor Material snapshot query failed.", { caseSessionId });
    throw new Error("Counselor Material is unavailable");
  }
  if (data === null) return null;
  const snapshot = record(data);
  if (!snapshot || typeof snapshot.sourceVersionId !== "string" || typeof snapshot.capturedAt !== "string" || !Array.isArray(snapshot.pages)) {
    throw new Error("Counselor Material is unavailable");
  }
  const pages: CounselorMaterialPage[] = [];
  for (const value of snapshot.pages) {
    const page = record(value);
    const content = record(page?.richTextContent);
    if (!page || typeof page.id !== "string" || typeof page.title !== "string" || !content || content.type !== "doc" || !Array.isArray(content.content)) {
      throw new Error("Counselor Material is unavailable");
    }
    pages.push({ id: page.id, title: page.title, richTextContent: content });
  }
  return { sourceVersionId: snapshot.sourceVersionId, capturedAt: snapshot.capturedAt, pages };
}

/** Uses the same authenticated, case-scoped RPC as the counselor page. */
export async function getAuthorizedCounselorMaterialPdfPages(caseSessionId: string): Promise<CounselorMaterialPage[] | null> {
  try {
    const snapshot = await getCaseSessionCounselorMaterialSnapshot(caseSessionId);
    return snapshot?.pages.length ? snapshot.pages : null;
  } catch {
    // Treat authorization and lookup failures identically so this endpoint cannot
    // reveal whether a case-session or private snapshot exists.
    return null;
  }
}
