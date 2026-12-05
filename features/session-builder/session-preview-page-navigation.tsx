"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PreviewPageOption = { id: string; title: string };

export function previewPagePosition(pages: PreviewPageOption[], selectedPageId: string | null) {
  const selectedIndex = pages.findIndex((page) => page.id === selectedPageId);
  const index = selectedIndex < 0 ? 0 : selectedIndex;
  return {
    index,
    page: pages[index] ?? null,
    canPrevious: index > 0,
    canNext: index < pages.length - 1,
  };
}

export function adjacentPreviewPageId(pages: PreviewPageOption[], selectedPageId: string | null, direction: -1 | 1) {
  const { index } = previewPagePosition(pages, selectedPageId);
  return pages[index + direction]?.id ?? null;
}

export function SessionPreviewPageNavigation({ pages, selectedPageId, label, onSelect }: {
  pages: PreviewPageOption[];
  selectedPageId: string | null;
  label: string;
  onSelect: (pageId: string) => void;
}) {
  const { index, page, canPrevious, canNext } = previewPagePosition(pages, selectedPageId);
  if (!page) return null;

  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:flex sm:w-full sm:gap-3" data-preview-page-navigation={label}>
    <nav aria-label={`${label} page navigation`} className="col-start-1 row-start-1 flex min-w-0 items-center gap-2 sm:flex-1">
      <button type="button" aria-label={`Previous ${label} page`} title="Previous page" onClick={() => {
        const target = adjacentPreviewPageId(pages, page.id, -1);
        if (target) onSelect(target);
      }} disabled={!canPrevious} className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-white text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45">
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <Select value={page.id} onValueChange={onSelect}>
        <SelectTrigger aria-label={`Select ${label} page`} className="min-w-0 flex-1 sm:w-auto sm:flex-1"><SelectValue /></SelectTrigger>
        <SelectContent>{pages.map((option, pageIndex) => <SelectItem key={option.id} value={option.id} className="whitespace-normal">Page {pageIndex + 1}: {option.title.trim() || "Untitled Page"}</SelectItem>)}</SelectContent>
      </Select>
      <button type="button" aria-label={`Next ${label} page`} title="Next page" onClick={() => {
        const target = adjacentPreviewPageId(pages, page.id, 1);
        if (target) onSelect(target);
      }} disabled={!canNext} className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-white text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45">
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </nav>
    <span aria-live="polite" className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm text-text-muted">Page {index + 1} of {pages.length}</span>
  </div>;
}
