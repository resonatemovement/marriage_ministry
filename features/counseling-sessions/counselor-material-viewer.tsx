"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ChevronLeft, ChevronRight, Download, Eye, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CounselorMaterialPage } from "@/features/session-builder/counselor-material-model";
import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";

type PdfAction = "preview" | "download";

export function CounselorMaterialCaseViewer({ caseSessionId, pages }: { caseSessionId: string; pages: CounselorMaterialPage[] }) {
  const [open, setOpen] = useState(false);
  const [selectedPageId, setSelectedPageId] = useState(pages[0]?.id ?? "");
  const [pendingAction, setPendingAction] = useState<PdfAction | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportPendingRef = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(0, pages.findIndex((page) => page.id === selectedPageId));
  const selected = pages[selectedIndex] ?? pages[0] ?? null;

  useEffect(() => {
    if (open && contentRef.current) contentRef.current.scrollTop = 0;
  }, [open, selected?.id]);

  async function exportPdf(action: PdfAction) {
    if (exportPendingRef.current) return;
    setExportError(null);
    const previewWindow = action === "preview" ? window.open("about:blank", "_blank") : null;
    if (action === "preview" && !previewWindow) {
      setExportError("Allow pop-ups to preview the Counselor Material PDF.");
      return;
    }
    if (previewWindow) previewWindow.opener = null;
    exportPendingRef.current = true;
    setPendingAction(action);
    try {
      const response = await fetch(`/api/case-sessions/${encodeURIComponent(caseSessionId)}/counselor-material-pdf${action === "download" ? "?download=1" : ""}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/pdf" },
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) throw new Error("PDF unavailable");
      const objectUrl = URL.createObjectURL(await response.blob());
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      if (action === "preview" && previewWindow) previewWindow.location.replace(objectUrl);
      else {
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = "Counselor Material.pdf";
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
      }
    } catch {
      previewWindow?.close();
      setExportError("Counselor Material PDF could not be prepared. Please try again.");
    } finally {
      exportPendingRef.current = false;
      setPendingAction(null);
    }
  }

  if (!pages.length) return <p className="rounded-lg border border-dashed border-border p-6 text-sm text-text-muted">No Counselor Material was published when this Session was activated.</p>;

  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild>
      <button type="button" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-primary/90 focus-visible:bg-brand-primary/90 focus-visible:outline-none sm:w-fit">
        <Eye className="size-4" aria-hidden="true" />View Counselor Material
      </button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55" />
      <Dialog.Content aria-describedby="counselor-material-viewer-description" className="fixed inset-0 z-50 flex min-h-0 min-w-0 flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] shadow-xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[calc(100dvh-2rem)] sm:max-h-[900px] sm:w-[calc(100vw-2rem)] sm:max-w-[1200px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl md:w-[90vw]">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <Dialog.Title className="font-heading text-lg font-bold text-text-primary sm:text-xl">Counselor Material</Dialog.Title>
            <Dialog.Description id="counselor-material-viewer-description" className="mt-1 text-sm text-text-muted">Read-only resources captured for this active Session.</Dialog.Description>
          </div>
          <Dialog.Close asChild><button type="button" aria-label="Close Counselor Material" className="grid size-11 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary focus-visible:bg-surface-muted focus-visible:text-text-primary focus-visible:outline-none"><X className="size-5" aria-hidden="true" /></button></Dialog.Close>
        </header>

        <div className="grid min-w-0 shrink-0 gap-3 border-b border-border bg-surface-muted/40 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label="Previous Counselor Material page" onClick={() => setSelectedPageId(pages[selectedIndex - 1]?.id ?? selected?.id ?? "")} disabled={selectedIndex === 0} className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-white text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"><ChevronLeft className="size-5" aria-hidden="true" /></button>
            <Select value={selected?.id ?? ""} onValueChange={setSelectedPageId}>
              <SelectTrigger aria-label="Select Counselor Material page" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
              <SelectContent>{pages.map((page, index) => <SelectItem key={page.id} value={page.id} className="whitespace-normal">Page {index + 1}: {page.title.trim() || "Untitled Page"}</SelectItem>)}</SelectContent>
            </Select>
            <button type="button" aria-label="Next Counselor Material page" onClick={() => setSelectedPageId(pages[selectedIndex + 1]?.id ?? selected?.id ?? "")} disabled={selectedIndex === pages.length - 1} className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-white text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"><ChevronRight className="size-5" aria-hidden="true" /></button>
            <span aria-live="polite" className="hidden shrink-0 text-sm text-text-muted sm:inline">Page {selectedIndex + 1} of {pages.length}</span>
          </div>
          <span aria-live="polite" className="text-sm text-text-muted sm:hidden">Page {selectedIndex + 1} of {pages.length}</span>
        </div>

        {exportError ? <p role="alert" className="shrink-0 px-4 pt-3 text-sm text-danger-strong sm:px-6">{exportError}</p> : null}

        <div ref={contentRef} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-5 sm:px-8 sm:py-8">
          {selected ? <article className="mx-auto min-w-0 max-w-5xl break-words rounded-lg border border-border bg-white p-5 sm:p-8">
            {selected.title.trim() ? <h2 className="mb-5 break-words font-heading text-2xl font-bold text-text-primary">{selected.title}</h2> : null}
            <RichTextReadOnly content={selected.richTextContent} />
          </article> : null}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-4 py-3 sm:px-6">
          <span role="status" className="sr-only">{pendingAction ? `Preparing Counselor Material PDF for ${pendingAction}.` : ""}</span>
          <button type="button" onClick={() => void exportPdf("preview")} aria-busy={pendingAction === "preview"} disabled={pendingAction !== null} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-white px-3 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-wait disabled:opacity-60 sm:flex-none">
            <Eye className="size-4" aria-hidden="true" />{pendingAction === "preview" ? "Preparing…" : "Preview PDF"}
          </button>
          <button type="button" onClick={() => void exportPdf("download")} aria-busy={pendingAction === "download"} disabled={pendingAction !== null} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-white px-3 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-wait disabled:opacity-60 sm:flex-none">
            <Download className="size-4" aria-hidden="true" />{pendingAction === "download" ? "Preparing…" : "Download PDF"}
          </button>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
