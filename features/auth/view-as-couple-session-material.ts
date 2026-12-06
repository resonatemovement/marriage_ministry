import "server-only";

import type { StagedMaterialBlock } from "@/features/session-builder/editor-model";
import type { ResourceCategory } from "@/features/resource-library/policy";
import { safeHttpUrl } from "@/features/session-materials-export/model";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTrustedViewAsContext } from "./view-as-context";

export type ViewAsCoupleSessionSummary = {
  id: string;
  actualSequence: number;
  number: number;
  title: string;
  status: "active" | "completed";
};

export type ViewAsCoupleSessionMaterial = {
  session: ViewAsCoupleSessionSummary & { caseCompleted: boolean };
  materials: StagedMaterialBlock[];
};

type ViewAsSessionMaterialRpc = {
  rpc(name: "get_view_as_couple_session_material_sessions"): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  rpc(name: "get_view_as_couple_session_material", args: { target_case_session_id: string }): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNullableString = (value: unknown): value is string | null => value === null || isString(value);
const isPositiveNumber = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const RESOURCE_CATEGORIES = new Set<ResourceCategory>(["image", "document", "audio", "video"]);
const SESSION_STATUSES = new Set(["active", "completed"]);
const BLOCK_TYPES = new Set(["rich_text", "video_link", "library_resource"]);

function decodeSession(value: unknown): ViewAsCoupleSessionSummary | null {
  if (!isObject(value)
    || !isString(value.id)
    || !isPositiveNumber(value.actualSequence)
    || !isPositiveNumber(value.number)
    || !isString(value.title)
    || !isString(value.status)
    || !SESSION_STATUSES.has(value.status)) return null;
  return { id: value.id, actualSequence: value.actualSequence, number: value.number, title: value.title, status: value.status as ViewAsCoupleSessionSummary["status"] };
}

function decodeMaterial(value: unknown): StagedMaterialBlock | null {
  if (!isObject(value)
    || !isString(value.key)
    || !isString(value.persistedId)
    || !isString(value.blockType)
    || !BLOCK_TYPES.has(value.blockType)
    || !isNullableString(value.title)
    || !isNullableString(value.url)
    || !isNullableString(value.description)
    || !isNullableString(value.resourceId)
    || !isNullableString(value.resourceVersionId)
    || !(value.resourceCategory === null || (isString(value.resourceCategory) && RESOURCE_CATEGORIES.has(value.resourceCategory as ResourceCategory)))) return null;

  const richTextContent = value.richTextContent === null ? null : isObject(value.richTextContent) ? value.richTextContent : undefined;
  if (richTextContent === undefined) return null;

  const blockType = value.blockType as StagedMaterialBlock["blockType"];
  const safeUrl = value.url === null ? null : safeHttpUrl(value.url);
  if (blockType === "rich_text" && (!richTextContent || value.url !== null || value.resourceId !== null || value.resourceVersionId !== null || value.resourceCategory !== null)) return null;
  if (blockType === "video_link" && (!safeUrl || richTextContent !== null || value.resourceId !== null || value.resourceVersionId !== null || value.resourceCategory !== null)) return null;
  if (blockType === "library_resource" && (richTextContent !== null || value.url !== null || !value.resourceId || !value.resourceVersionId || !value.resourceCategory)) return null;

  let resource: StagedMaterialBlock["resource"] = null;
  if (value.resource !== null) {
    const raw = value.resource;
    if (!isObject(raw) || !isString(raw.id) || !isString(raw.title) || !isNullableString(raw.description)
      || !isString(raw.category) || !RESOURCE_CATEGORIES.has(raw.category as ResourceCategory)
      || raw.archivedAt !== null || raw.createdAt !== "" || raw.updatedAt !== "" || raw.canManage !== false
      || !isObject(raw.currentVersion) || !isString(raw.currentVersion.originalFilename)
      || !isString(raw.currentVersion.mimeType) || typeof raw.currentVersion.sizeBytes !== "number"
      || !Number.isFinite(raw.currentVersion.sizeBytes) || !isString(raw.currentVersion.uploadedAt)
      || raw.previewUrl !== null) return null;
    resource = {
      id: raw.id,
      title: raw.title,
      description: raw.description,
      category: raw.category as ResourceCategory,
      archivedAt: null,
      createdAt: "",
      updatedAt: "",
      canManage: false,
      currentVersion: {
        originalFilename: raw.currentVersion.originalFilename,
        mimeType: raw.currentVersion.mimeType,
        sizeBytes: raw.currentVersion.sizeBytes,
        uploadedAt: raw.currentVersion.uploadedAt,
      },
      previewUrl: null,
    };
  }

  return {
    key: value.key,
    persistedId: value.persistedId,
    blockType,
    title: value.title ?? "",
    richTextContent,
    url: safeUrl ?? "",
    description: value.description ?? "",
    resourceId: value.resourceId,
    resourceVersionId: value.resourceVersionId,
    resourceCategory: value.resourceCategory as ResourceCategory | null,
    resource,
  };
}

/**
 * Lists only Sessions the selected Couple can navigate to. The browser supplies
 * no identity or Couple/case key; SQL derives those from the trusted context.
 * This data foundation is intentionally not mounted until activation review.
 */
export async function getViewAsCoupleSessionMaterialsSessions(): Promise<ViewAsCoupleSessionSummary[] | null> {
  const context = await getTrustedViewAsContext();
  if (!context || context.workspace !== "couple") return null;

  const supabase = await createServerSupabaseClient() as unknown as ViewAsSessionMaterialRpc;
  const { data, error } = await supabase.rpc("get_view_as_couple_session_material_sessions");
  if (error) throw new Error("The Couple Session list could not be loaded for this View as User session.");
  if (data === null) return null;
  if (!Array.isArray(data)) throw new Error("The Couple Session list response could not be verified.");
  const sessions = data.map(decodeSession);
  if (sessions.some((session) => session === null)) throw new Error("The Couple Session list response could not be verified.");
  return sessions as ViewAsCoupleSessionSummary[];
}

/**
 * Loads only immutable Session Material for the authorized subject. A caller-
 * supplied case-session ID is a selector, never an authorization input; SQL
 * checks its relationship and lifecycle against the selected Couple's case.
 */
export async function getViewAsCoupleSessionMaterial(caseSessionId: string): Promise<ViewAsCoupleSessionMaterial | null> {
  const context = await getTrustedViewAsContext();
  if (!context || context.workspace !== "couple") return null;
  if (!/^[0-9a-f-]{36}$/i.test(caseSessionId)) return null;

  const supabase = await createServerSupabaseClient() as unknown as ViewAsSessionMaterialRpc;
  const { data, error } = await supabase.rpc("get_view_as_couple_session_material", { target_case_session_id: caseSessionId });
  if (error) throw new Error("Session Material could not be loaded for this View as User session.");
  if (data === null) return null;
  if (!isObject(data) || !Array.isArray(data.materials)) throw new Error("Session Material response could not be verified.");
  const session = decodeSession(data.session);
  const materials = data.materials.map(decodeMaterial);
  if (!session || !isObject(data.session) || typeof data.session.caseCompleted !== "boolean" || materials.some((block) => block === null)) {
    throw new Error("Session Material response could not be verified.");
  }

  return {
    session: { ...session, caseCompleted: data.session.caseCompleted },
    materials: materials as StagedMaterialBlock[],
  };
}
