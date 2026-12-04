import type { Json } from "@/types/database.generated";

import { canPublishSession, isValidMaterialUrl, normalizeSessionTitle, reorderedBlockIds, richTextHasMeaningfulContent, type SessionStatus } from "./model";
import type { MaterialBlockType, SessionMaterialBlock, SessionSummary } from "./types";
import type { ResourceCategory } from "@/features/resource-library/policy";
import type { ResourceLibraryItem } from "@/features/resource-library/presentation";
import type { ImportedPdfPage } from "./pdf-import/types";

export type StagedMaterialBlock = {
  key: string;
  persistedId: string | null;
  blockType: MaterialBlockType;
  title: string;
  richTextContent: Record<string, unknown> | null;
  url: string;
  description: string;
  isRecommended?: boolean;
  resourceId?: string | null;
  resourceVersionId?: string | null;
  resourceCategory?: ResourceCategory | null;
  resource?: ResourceLibraryItem | null;
};

export type SessionEditorState = {
  sessionId: string | null;
  status: SessionStatus;
  title: string;
  isFinal: boolean;
  blocks: StagedMaterialBlock[];
};

export const emptyRichText: Record<string, unknown> = { type: "doc", content: [{ type: "paragraph" }] };

export function sessionEditorServerRevision(
  session: Pick<SessionSummary, "id" | "updatedAt"> | null,
  blocks: SessionMaterialBlock[],
  counselorDraftId?: string | null,
  counselorPublishedVersionNumber?: number | null,
): string {
  const materialRecommendationRevision = JSON.stringify(blocks.map((block) => [block.id, block.position, block.isRecommended === true]));
  return `${session?.id ?? ""}:${session?.updatedAt ?? ""}:${materialRecommendationRevision}:${counselorDraftId ?? ""}:${counselorPublishedVersionNumber ?? ""}`;
}

export function initialSessionEditorState(session: SessionSummary | null, blocks: SessionMaterialBlock[] = []): SessionEditorState {
  return {
    sessionId: session?.id ?? null,
    status: session?.status ?? "draft",
    title: session?.title ?? "",
    isFinal: session?.isFinal ?? false,
    blocks: blocks.map((block) => ({
      key: block.id,
      persistedId: block.id,
      blockType: block.blockType,
      title: block.title ?? "",
      richTextContent: block.richTextContent,
      url: block.url ?? "",
      description: block.description ?? "",
      isRecommended: block.isRecommended ?? false,
      resourceId: block.resourceId ?? null,
      resourceCategory: block.resourceCategory ?? null,
      resource: block.resource ?? null,
    })),
  };
}

export function newStagedBlock(blockType: MaterialBlockType): StagedMaterialBlock {
  return {
    key: `local:${crypto.randomUUID()}`,
    persistedId: null,
    blockType,
    title: "",
    richTextContent: blockType === "rich_text" ? structuredClone(emptyRichText) : null,
    url: "",
    description: "",
    isRecommended: blockType === "rich_text",
    resourceId: null,
    resourceVersionId: null,
    resourceCategory: null,
    resource: null,
  };
}

export function sessionMaterialPagesFromPdfImport(pages: ImportedPdfPage[]): StagedMaterialBlock[] {
  return pages.map((page) => ({
    ...newStagedBlock("rich_text"),
    title: page.title.trim(),
    richTextContent: page.content,
  }));
}

export function newLibraryResourceBlock(category: ResourceCategory): StagedMaterialBlock {
  return { ...newStagedBlock("library_resource"), resourceCategory: category };
}

export function selectLibraryResource(block: StagedMaterialBlock, resource: ResourceLibraryItem): StagedMaterialBlock {
  if (block.blockType !== "library_resource" || block.resourceCategory !== resource.category || resource.archivedAt) return block;
  return { ...block, resourceId: resource.id, resource };
}

export function libraryResourceBlockIsComplete(block: StagedMaterialBlock): boolean {
  return block.blockType === "library_resource" && Boolean(block.resourceId && block.resourceCategory && block.resource?.id === block.resourceId
    && block.resource.category === block.resourceCategory && !block.resource.archivedAt);
}

export function removeStagedBlock(blocks: StagedMaterialBlock[], key: string): StagedMaterialBlock[] {
  if (!blocks.some((block) => block.key === key)) return blocks;
  return blocks.filter((block) => block.key !== key);
}

export function duplicateStagedBlock(blocks: StagedMaterialBlock[], key: string): StagedMaterialBlock[] {
  const index = blocks.findIndex((block) => block.key === key);
  if (index < 0) return blocks;
  const source = blocks[index];
  const copy = { ...source, key: `local:${crypto.randomUUID()}`, persistedId: null,
    isRecommended: source.blockType === "rich_text",
    richTextContent: source.richTextContent ? structuredClone(source.richTextContent) : null };
  return [...blocks.slice(0, index + 1), copy, ...blocks.slice(index + 1)];
}

export function moveStagedBlock(blocks: StagedMaterialBlock[], activeKey: string, overKey: string): StagedMaterialBlock[] {
  const keys = reorderedBlockIds(blocks.map((block) => block.key), activeKey, overKey);
  return keys.map((key) => blocks.find((block) => block.key === key)!);
}

export function moveStagedBlockWithinType(blocks: StagedMaterialBlock[], blockType: MaterialBlockType, activeKey: string, overKey: string): StagedMaterialBlock[] {
  const sameType = blocks.filter((block) => blockType === "library_resource"
    ? block.blockType !== "rich_text" : block.blockType === blockType);
  const orderedKeys = reorderedBlockIds(sameType.map((block) => block.key), activeKey, overKey);
  if (orderedKeys.every((key, index) => key === sameType[index]?.key)) return blocks;
  const byKey = new Map(sameType.map((block) => [block.key, block]));
  let index = 0;
  return blocks.map((block) => (blockType === "library_resource" ? block.blockType !== "rich_text" : block.blockType === blockType)
    ? byKey.get(orderedKeys[index++])! : block);
}

function normalizedBlock(block: StagedMaterialBlock) {
  return {
    identity: block.persistedId ?? block.key,
    blockType: block.blockType,
    title: normalizeSessionTitle(block.title),
    richTextContent: block.blockType === "rich_text" ? block.richTextContent : null,
    url: block.blockType === "video_link" ? block.url.trim() : "",
    description: normalizeSessionTitle(block.description),
    isRecommended: block.isRecommended === true,
    resourceId: block.blockType === "library_resource" ? block.resourceId : null,
    resourceCategory: block.blockType === "library_resource" ? block.resourceCategory : null,
  };
}

export function editorStateIsDirty(current: SessionEditorState, baseline: SessionEditorState) {
  return JSON.stringify({ title: normalizeSessionTitle(current.title), isFinal: current.isFinal, blocks: current.blocks.map(normalizedBlock) })
    !== JSON.stringify({ title: normalizeSessionTitle(baseline.title), isFinal: baseline.isFinal, blocks: baseline.blocks.map(normalizedBlock) });
}

export function sessionEditorPageIsDirty(sessionDirty: boolean, homeworkDirty: boolean) {
  return sessionDirty || homeworkDirty;
}

export function restoreSessionEditorState(baseline: SessionEditorState): SessionEditorState {
  return structuredClone(baseline);
}

export function sessionSaveError(state: SessionEditorState): string | null {
  if (!normalizeSessionTitle(state.title)) return "Enter a session title.";
  if (state.blocks.some((block) => block.blockType === "video_link" && !isValidMaterialUrl(block.url))) {
    return "Enter a valid http or https URL for each Video / Link block.";
  }
  if (state.blocks.some((block) => block.blockType === "library_resource" && (!block.resourceId || !block.resourceCategory))) return "Select a Resource for each library block.";
  return null;
}

export function sessionPublishError(state: SessionEditorState): string | null {
  const resourceError = sessionSaveError(state);
  if (resourceError) return resourceError;
  const emptyPage = state.blocks.find((block) => block.blockType === "rich_text" && !richTextHasMeaningfulContent(block.richTextContent));
  if (emptyPage) {
    const pageTitle = normalizeSessionTitle(emptyPage.title) || "Untitled Page";
    return `Complete or remove “${pageTitle}” before publishing.`;
  }
  return canPublishSession(state.title, state.blocks.map((block) => ({
    blockType: block.blockType,
    richTextContent: block.richTextContent,
    url: block.url,
  })));
}

export function materialForRpc(blocks: StagedMaterialBlock[]): Json {
  return blocks.map((block) => ({
    ...(block.persistedId ? { id: block.persistedId } : { client_id: block.key }),
    block_type: block.blockType,
    title: normalizeSessionTitle(block.title) || null,
    rich_text_content: block.blockType === "rich_text" ? block.richTextContent as Json : null,
    url: block.blockType === "video_link" ? block.url.trim() : null,
    description: normalizeSessionTitle(block.description) || null,
    is_recommended: block.isRecommended === true,
    ...(block.blockType === "library_resource" ? { resource_id: block.resourceId, resource_category: block.resourceCategory } : {}),
  }));
}

export type PersistedResult = { sessionId: string; status: "draft" | "published"; title: string; isFinal: boolean; blocks: StagedMaterialBlock[] };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function sessionStateFromRpc(value: Json, previousBlocks: StagedMaterialBlock[]): PersistedResult | null {
  const result = record(value);
  if (!result || typeof result.session_id !== "string" || typeof result.title !== "string"
    || (result.status !== "draft" && result.status !== "published") || typeof result.is_final !== "boolean" || !Array.isArray(result.blocks)) return null;

  const blocks: StagedMaterialBlock[] = [];
  for (const item of result.blocks) {
    const block = record(item);
    if (!block || typeof block.id !== "string" || (block.block_type !== "rich_text" && block.block_type !== "video_link" && block.block_type !== "library_resource")
      || typeof block.position !== "number" || typeof block.title !== "string" && block.title !== null
      || typeof block.url !== "string" && block.url !== null
      || typeof block.description !== "string" && block.description !== null
      || typeof block.is_recommended !== "boolean") return null;
    const matched = previousBlocks.find((existing) => existing.persistedId === block.id || existing.key === block.client_id);
    const richTextContent = record(block.rich_text_content);
    if (block.block_type === "rich_text" && !richTextContent) return null;
    if (block.block_type === "library_resource" && (typeof block.resource_id !== "string"
      || !["image", "document", "audio", "video"].includes(String(block.resource_category)))) return null;
    if (block.position !== blocks.length) return null;
    blocks.push({
      key: matched?.key ?? block.id,
      persistedId: block.id,
      blockType: block.block_type,
      title: block.title ?? "",
      richTextContent,
      url: block.url ?? "",
      description: block.description ?? "",
      isRecommended: block.is_recommended,
      resourceId: block.block_type === "library_resource" ? block.resource_id as string : null,
      resourceCategory: block.block_type === "library_resource" ? block.resource_category as ResourceCategory : null,
      resource: block.block_type === "library_resource" && matched?.resourceId === block.resource_id ? matched?.resource : null,
    });
  }
  if (new Set(blocks.map((block) => block.persistedId)).size !== blocks.length) return null;
  return { sessionId: result.session_id, status: result.status, title: result.title, isFinal: result.is_final, blocks };
}
