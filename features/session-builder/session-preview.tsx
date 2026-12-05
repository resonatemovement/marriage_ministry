"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";

import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsListViewport, TabsTrigger } from "@/components/ui/tabs";
import { RichTextDocument } from "@/components/shared/rich-text-document";
import { HomeworkPreviewContent, VideoLinkPreview } from "@/features/homework/homework-preview";
import type { HomeworkPage, StagedHomeworkBlock } from "@/features/homework/homework-editor-model";
import type { StagedMaterialBlock } from "./editor-model";
import { CounselorMaterialPagesView } from "./counselor-material-editor";
import type { CounselorMaterialPage } from "./counselor-material-model";
import { SessionPreviewPageNavigation, previewPagePosition } from "./session-preview-page-navigation";
import { formatResourceFileSize, formatResourceFileType } from "@/features/resource-library/policy";

export function sessionPreviewTargetPage(pages: StagedMaterialBlock[], currentKey: string | null, direction: -1 | 1) {
  const { index } = sessionPreviewPagePosition(pages, currentKey);
  return pages[index + direction]?.key ?? null;
}

export function sessionPreviewPagePosition(pages: StagedMaterialBlock[], currentKey: string | null) {
  const index = Math.max(0, pages.findIndex(({ key }) => key === currentKey));
  return { index, pageNumber: pages.length ? index + 1 : 0, canPrevious: index > 0, canNext: index < pages.length - 1 };
}

export function SessionPreview({ open, onOpenChange, tab, onTabChange, materialBlocks, homeworkBlocks, homeworkPages, homeworkPreviewUnavailable = false, counselorMaterialPages = [], canPreviewCounselorMaterial = false, resourceAccess = {} }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: "material" | "homework" | "counselor-material";
  onTabChange: (tab: "material" | "homework" | "counselor-material") => void;
  materialBlocks: StagedMaterialBlock[];
  homeworkBlocks: StagedHomeworkBlock[];
  homeworkPages: HomeworkPage[];
  homeworkPreviewUnavailable?: boolean;
  counselorMaterialPages?: CounselorMaterialPage[];
  canPreviewCounselorMaterial?: boolean;
  resourceAccess?: Record<string, string>;
}) {
  const backToEditing = useRef<HTMLButtonElement>(null);
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" showCloseButton={false} className="h-dvh w-full max-w-none gap-0 overflow-hidden p-0 sm:w-[min(72rem,calc(100vw-2rem))] sm:max-w-none"
      onOpenAutoFocus={(event) => { event.preventDefault(); backToEditing.current?.focus(); }}>
      <SheetHeader className="flex-none flex-row items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-8 sm:py-6">
        <div className="min-w-0"><SheetTitle className="text-xl text-text-primary sm:text-2xl">Preview</SheetTitle><SheetDescription className="mt-1">Review the current staged Session Material, Homework, and Counselor Material.</SheetDescription></div>
        <SheetClose asChild><button ref={backToEditing} type="button" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-semibold text-brand-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:text-brand-primary"><ArrowLeft className="size-4" aria-hidden="true" />Back to Editing</button></SheetClose>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-7">
        <SessionPreviewTabs tab={tab} onTabChange={onTabChange} materialBlocks={materialBlocks} homeworkBlocks={homeworkBlocks} homeworkPages={homeworkPages} homeworkPreviewUnavailable={homeworkPreviewUnavailable} counselorMaterialPages={counselorMaterialPages} canPreviewCounselorMaterial={canPreviewCounselorMaterial} resourceAccess={resourceAccess} />
      </div>
    </SheetContent>
  </Sheet>;
}

export function SessionPreviewTabs({ tab, onTabChange, materialBlocks, homeworkBlocks, homeworkPages, homeworkPreviewUnavailable = false, counselorMaterialPages = [], canPreviewCounselorMaterial = false, resourceAccess = {} }: {
  tab: "material" | "homework" | "counselor-material";
  onTabChange: (tab: "material" | "homework" | "counselor-material") => void;
  materialBlocks: StagedMaterialBlock[];
  homeworkBlocks: StagedHomeworkBlock[];
  homeworkPages: HomeworkPage[];
  homeworkPreviewUnavailable?: boolean;
  counselorMaterialPages?: CounselorMaterialPage[];
  canPreviewCounselorMaterial?: boolean;
  resourceAccess?: Record<string, string>;
}) {
  const materialPages = materialBlocks.filter((block) => block.blockType === "rich_text");
  const [selectedMaterialPageKey, setSelectedMaterialPageKey] = useState<string | null>(null);
  const [selectedHomeworkPageId, setSelectedHomeworkPageId] = useState<string | null>(null);
  const [selectedCounselorMaterialPageId, setSelectedCounselorMaterialPageId] = useState<string | null>(null);
  const shouldScrollToMaterialPage = useRef(false);
  const materialPageHeadingRef = useRef<HTMLElement>(null);
  const materialPagePosition = sessionPreviewPagePosition(materialPages, selectedMaterialPageKey);
  const selectedMaterialPageKeyForControls = materialPages[materialPagePosition.index]?.key ?? null;
  const visibleHomeworkPages = homeworkPages.length ? homeworkPages : [{ id: "00000000-0000-4000-8000-000000000001", title: "Page 1", position: 0 }];
  const homeworkNavigationPages = homeworkPages.length || homeworkBlocks.length ? visibleHomeworkPages : [];
  const homeworkPagePosition = previewPagePosition(visibleHomeworkPages, selectedHomeworkPageId);
  const selectedHomeworkPageIdForControls = homeworkPagePosition.page?.id ?? null;
  const counselorMaterialPagePosition = previewPagePosition(counselorMaterialPages, selectedCounselorMaterialPageId);
  const selectedCounselorMaterialPageIdForControls = counselorMaterialPagePosition.page?.id ?? null;

  useEffect(() => {
    if (!shouldScrollToMaterialPage.current) return;
    shouldScrollToMaterialPage.current = false;
    scrollToSessionMaterialHeading(materialPageHeadingRef.current);
  }, [selectedMaterialPageKey]);

  function selectMaterialPage(pageKey: string) {
    if (materialPages[materialPagePosition.index]?.key === pageKey) return;
    shouldScrollToMaterialPage.current = true;
    setSelectedMaterialPageKey(pageKey);
  }

  function selectHomeworkPage(pageId: string) {
    if (visibleHomeworkPages.some((page) => page.id === pageId)) setSelectedHomeworkPageId(pageId);
  }

  return <Tabs value={tab} onValueChange={(value) => onTabChange(value as "material" | "homework" | "counselor-material")}>
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <TabsListViewport className="w-full sm:w-auto"><TabsList aria-label="Preview sections" className="w-full sm:w-auto"><TabsTrigger value="material" className="flex-1 sm:flex-none">Session Material</TabsTrigger><TabsTrigger value="homework" className="flex-1 sm:flex-none">Homework</TabsTrigger>{canPreviewCounselorMaterial ? <TabsTrigger value="counselor-material" className="flex-1 sm:flex-none">Counselor Material</TabsTrigger> : null}</TabsList></TabsListViewport>
          </div>
          <TabsContent value="material"><div className="grid min-w-0 gap-5"><SessionPreviewPageNavigation pages={materialPages.map((page) => ({ id: page.key, title: page.title }))} selectedPageId={selectedMaterialPageKeyForControls} label="Session Material" onSelect={selectMaterialPage} /><SessionMaterialPreviewContent blocks={materialBlocks} resourceAccess={resourceAccess} fullWidth pageCountPlacement="external" selectedPageKey={selectedMaterialPageKeyForControls} onPageSelect={selectMaterialPage} pageHeadingRef={materialPageHeadingRef} /></div></TabsContent>
          <TabsContent value="homework">{homeworkPreviewUnavailable ? <p role="alert" className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">Homework preview could not be loaded. Please try again.</p> : <div className="grid min-w-0 gap-5"><SessionPreviewPageNavigation pages={homeworkNavigationPages.map(({ id, title }) => ({ id, title }))} selectedPageId={selectedHomeworkPageIdForControls} label="Homework" onSelect={selectHomeworkPage} /><HomeworkPreviewContent blocks={homeworkBlocks} pages={visibleHomeworkPages} selectedPageIndex={homeworkPagePosition.index} onPageIndexChange={(pageIndex) => selectHomeworkPage(visibleHomeworkPages[pageIndex]!.id)} showPageControls={false} showPageCounter={false} /></div>}</TabsContent>
          {canPreviewCounselorMaterial ? <TabsContent value="counselor-material"><div className="grid min-w-0 gap-5"><SessionPreviewPageNavigation pages={counselorMaterialPages.map(({ id, title }) => ({ id, title }))} selectedPageId={selectedCounselorMaterialPageIdForControls} label="Counselor Material" onSelect={setSelectedCounselorMaterialPageId} /><CounselorMaterialPagesView pages={counselorMaterialPages} selectedPageId={selectedCounselorMaterialPageIdForControls} emptyMessage="No Counselor Material pages in this draft." /></div></TabsContent> : null}
  </Tabs>;
}

export function SessionMaterialPageControls({ currentPage, totalPages, canPrevious, canNext, onPrevious, onNext, className = "" }: {
  currentPage: number;
  totalPages: number;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  className?: string;
}) {
  return <nav aria-label="Session Material page controls" className={`flex shrink-0 items-center gap-2 ${className}`}>
    <span className="whitespace-nowrap text-sm font-medium text-text-muted">Page {currentPage} of {totalPages}</span>
    <button type="button" aria-label="Previous Session Material page" title="Previous page" disabled={!canPrevious} onClick={onPrevious} className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"><ArrowLeft className="size-4" aria-hidden="true" /></button>
    <button type="button" aria-label="Next Session Material page" title="Next page" disabled={!canNext} onClick={onNext} className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"><ArrowRight className="size-4" aria-hidden="true" /></button>
  </nav>;
}

export function scrollToSessionMaterialHeading(heading: Pick<HTMLElement, "scrollIntoView"> | null) {
  heading?.scrollIntoView({ behavior: "instant", block: "start" });
}

export function SessionMaterialPreviewContent({ blocks, resourceAccess = {}, fullWidth = false, pageCountPlacement = "inside", onPageChange, selectedPageKey, onPageSelect, pageHeadingRef }: { blocks: StagedMaterialBlock[]; resourceAccess?: Record<string, string>; fullWidth?: boolean; pageCountPlacement?: "inside" | "external"; onPageChange?: (page: number) => void; selectedPageKey?: string | null; onPageSelect?: (pageKey: string) => void; pageHeadingRef?: Ref<HTMLElement> }) {
  const pages = blocks.filter((block) => block.blockType === "rich_text");
  const resources = blocks.filter((block) => block.blockType !== "rich_text");
  const [internalPageKey, setInternalPageKey] = useState<string | null>(null);
  const pageKey = selectedPageKey === undefined ? internalPageKey : selectedPageKey;

  if (!pages.length && !resources.length) return <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">No Session Material yet.</p>;
  const { index: pageIndex } = sessionPreviewPagePosition(pages, pageKey);
  const page = pages[pageIndex];
  function navigatePage(direction: -1 | 1) {
    if (!page) return;
    const targetKey = sessionPreviewTargetPage(pages, page.key, direction);
    if (!targetKey) return;
    if (selectedPageKey === undefined) setInternalPageKey(targetKey);
    onPageSelect?.(targetKey);
    onPageChange?.(pages.findIndex(({ key }) => key === targetKey) + 1);
  }
  return <div className={fullWidth ? "grid w-full gap-8" : "mx-auto grid max-w-3xl gap-8"}>
    {page ? <section ref={pageHeadingRef} aria-label="Session Material Page" className="scroll-mt-20 grid gap-5">
      {pageCountPlacement === "inside" ? <p className="text-sm font-medium text-text-muted">Page {pageIndex + 1} of {pages.length}</p> : null}
      {page.richTextContent ? <RichTextDocument title={page.title} content={page.richTextContent} /> : null}
      <nav aria-label="Page navigation" className="flex items-center justify-between gap-3">
        <button type="button" disabled={pageIndex === 0} onClick={() => navigatePage(-1)} className="min-h-10 rounded-md border border-border px-4 py-2 text-sm font-semibold text-text-primary disabled:cursor-not-allowed disabled:opacity-50">Previous Page</button>
        <button type="button" disabled={pageIndex >= pages.length - 1} onClick={() => navigatePage(1)} className="min-h-10 rounded-md border border-border px-4 py-2 text-sm font-semibold text-text-primary disabled:cursor-not-allowed disabled:opacity-50">Next Page</button>
      </nav>
    </section> : null}
    {resources.length ? <section aria-labelledby="session-preview-resources"><h2 id="session-preview-resources" className="mb-4 font-heading text-xl font-bold text-text-primary">Resources</h2><div className="grid gap-4">{resources.map((resource) => resource.blockType === "library_resource"
      ? <LibraryResourcePreview key={resource.key} block={resource} url={resource.resourceId ? resourceAccess[resource.resourceId] ?? resource.resource?.previewUrl ?? undefined : undefined} />
      : <VideoLinkPreview key={resource.key} title={resource.title} description={resource.description} url={resource.url} />)}</div></section> : null}
  </div>;
}

function LibraryResourcePreview({ block, url }: { block: StagedMaterialBlock; url?: string }) {
  const resource = block.resource;
  if (!resource) return <p className="rounded-md border border-border p-4 text-sm text-text-muted">Resource unavailable.</p>;
  const version = block.resourceVersionId ? `?version=${encodeURIComponent(block.resourceVersionId)}` : "";
  const download = `/resource-library/${resource.id}/download${version}`;
  const open = `/resource-library/${resource.id}/open${version}`;
  return <article className="grid gap-3 rounded-lg border border-border bg-white p-4">
    <div><h3 className="text-base font-semibold text-text-primary">{resource.title}</h3>{resource.description ? <p className="mt-1 text-sm text-text-muted">{resource.description}</p> : null}</div>
    {resource.category === "image" && url ? <Image unoptimized src={url} alt={resource.title} width={960} height={540} className="max-h-[32rem] w-full rounded-md object-contain" /> : null}
    {resource.category === "audio" && url ? <audio controls src={url} aria-label={resource.title} className="w-full">Your browser cannot play this audio.</audio> : null}
    {resource.category === "video" && url ? <video controls src={url} aria-label={resource.title} className="max-h-[32rem] w-full rounded-md">Your browser cannot play this video.</video> : null}
    {resource.category === "document" ? <p className="text-sm text-text-muted">{formatResourceFileType(resource.currentVersion.mimeType)} · {formatResourceFileSize(resource.currentVersion.sizeBytes)}</p> : null}
    {!url && resource.category !== "document" ? <p role="status" className="text-sm text-text-muted">Loading private Resource…</p> : null}
    <div className="flex gap-4 text-sm font-semibold text-brand-primary"><a href={open} target="_blank" rel="noopener noreferrer">Open</a><a href={download} target="_blank" rel="noopener noreferrer">Download</a></div>
  </article>;
}
