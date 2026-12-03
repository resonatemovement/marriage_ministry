import { richTextHasMeaningfulContent } from "@/components/shared/authoring-completion";

export type CounselorMaterialPage = {
  id: string;
  title: string;
  richTextContent: Record<string, unknown>;
};

export type CounselorMaterialState = {
  draftId: string | null;
  draftVersionNumber: number | null;
  publishedVersionNumber: number | null;
  pages: CounselorMaterialPage[];
  publishedPages: CounselorMaterialPage[];
};

export const emptyCounselorMaterialState: CounselorMaterialState = {
  draftId: null,
  draftVersionNumber: null,
  publishedVersionNumber: null,
  pages: [],
  publishedPages: [],
};

export function counselorMaterialIsDirty(current: CounselorMaterialState, baseline: CounselorMaterialState) {
  return JSON.stringify(current.pages) !== JSON.stringify(baseline.pages);
}

function stableContent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableContent);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, entry]) => [key, stableContent(entry)]));
}

function publicationContent(pages: CounselorMaterialPage[]) {
  return JSON.stringify(pages.map(({ title, richTextContent }) => ({
    title,
    richTextContent: stableContent(richTextContent),
  })));
}

export function counselorMaterialHasUnpublishedChanges(state: CounselorMaterialState) {
  if (state.publishedVersionNumber === null) return true;
  return publicationContent(state.pages) !== publicationContent(state.publishedPages);
}

export function counselorMaterialPublishError(state: CounselorMaterialState) {
  if (!state.pages.length) return "Add at least one Counselor Material page before publishing.";
  if (state.pages.some((page) => !page.title.trim())) return "Add a title to every Counselor Material page before publishing.";
  if (state.pages.some((page) => !richTextHasMeaningfulContent(page.richTextContent))) return "Add content to every Counselor Material page before publishing.";
  return null;
}

export function reorderCounselorMaterialPage(pages: CounselorMaterialPage[], pageId: string, direction: -1 | 1) {
  const index = pages.findIndex((page) => page.id === pageId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= pages.length) return pages;
  const next = [...pages];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
