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
};

export const emptyCounselorMaterialState: CounselorMaterialState = {
  draftId: null,
  draftVersionNumber: null,
  publishedVersionNumber: null,
  pages: [],
};

export function counselorMaterialIsDirty(current: CounselorMaterialState, baseline: CounselorMaterialState) {
  return JSON.stringify(current.pages) !== JSON.stringify(baseline.pages);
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
