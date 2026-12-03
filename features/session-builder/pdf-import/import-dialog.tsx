"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowDown, ArrowUp, FileUp, LoaderCircle, Redo2, Split, Undo2, X } from "lucide-react";

import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { combineImportedPages, splitImportedPage, validImportedSplitPoints } from "./model";
import { createPdfImportReviewHistory, pdfImportReviewReducer } from "./review-history";
import type { PdfImportReviewState } from "./review-history";
import type { ImportedPdfPage, PdfImportAnalysis } from "./types";

const MAX_PDF_BYTES = 15 * 1024 * 1024;

export function SessionMaterialPdfImport({ onImport }: { onImport: (pages: ImportedPdfPage[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const confirming = useRef(false);
  const renameStart = useRef<PdfImportReviewState | null>(null);
  const [open, setOpen] = useState(false);
  const [analysis, setAnalysis] = useState<PdfImportAnalysis | null>(null);
  const [history, dispatch] = useReducer(pdfImportReviewReducer, { pages: [], selectedId: null, splitAfter: "" }, createPdfImportReviewHistory);
  const { pages, selectedId, splitAfter } = history.present;
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [view, setView] = useState<"original" | "converted">("converted");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => { abort.current?.abort(); if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);
  const selectedIndex = pages.findIndex((page) => page.id === selectedId);
  const selected = pages[selectedIndex] ?? pages[0];
  const paragraphs = useMemo(() => selected && Array.isArray(selected.content.content) ? selected.content.content : [], [selected]);
  const validSplitPoints = useMemo(() => new Set(selected ? validImportedSplitPoints(selected) : []), [selected]);

  function reset() {
    abort.current?.abort(); abort.current = null;
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    setPdfUrl(null); setAnalysis(null); dispatch({ type: "reset", next: { pages: [], selectedId: null, splitAfter: "" } }); renameStart.current = null; setPending(false); setError(null); setView("converted");
  }

  function close(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function analyze(file: File | undefined) {
    if (!file) return;
    setError(null);
    confirming.current = false;
    if (file.size > MAX_PDF_BYTES) { setError("Choose a PDF smaller than 15 MB."); return; }
    if (file.type && file.type !== "application/pdf") { setError("Choose a PDF file."); return; }
    setPending(true);
    const controller = new AbortController(); abort.current = controller;
    try {
      const form = new FormData(); form.set("file", file);
      const response = await fetch("/api/session-builder/import-pdf", { method: "POST", body: form, signal: controller.signal, cache: "no-store" });
      const payload = await response.json() as PdfImportAnalysis | { error?: string };
      if (!response.ok || !("pages" in payload) || !Array.isArray(payload.pages) || !payload.pages.length) {
        setError("error" in payload && typeof payload.error === "string" ? payload.error : "This PDF could not be analyzed. Choose another file and try again.");
        return;
      }
      const url = URL.createObjectURL(file);
      dispatch({ type: "reset", next: { pages: payload.pages, selectedId: payload.pages[0]?.id ?? null, splitAfter: "" } });
      setPdfUrl(url); setAnalysis(payload); setOpen(true);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError("The PDF could not be uploaded for analysis. Check your connection and try again.");
    } finally { if (abort.current === controller) abort.current = null; setPending(false); }
  }

  function movePage(direction: -1 | 1) {
    if (selectedIndex < 0) return;
    const nextIndex = selectedIndex + direction;
    if (nextIndex < 0 || nextIndex >= pages.length) return;
    const next = [...pages]; [next[selectedIndex], next[nextIndex]] = [next[nextIndex]!, next[selectedIndex]!];
    dispatch({ type: "change", next: { ...history.present, pages: next } });
  }

  function splitPage() {
    if (!selected || !splitAfter) return;
    const split = splitImportedPage(selected, Number(splitAfter));
    if (!split) return;
    const next = [...pages.slice(0, selectedIndex), ...split, ...pages.slice(selectedIndex + 1)];
    dispatch({ type: "change", next: { pages: next, selectedId: split[1].id, splitAfter: "" } });
  }

  function combineNext() {
    if (!selected || selectedIndex < 0 || selectedIndex >= pages.length - 1) return;
    const combined = combineImportedPages(selected, pages[selectedIndex + 1]);
    dispatch({ type: "change", next: { pages: [...pages.slice(0, selectedIndex), combined, ...pages.slice(selectedIndex + 2)], selectedId: combined.id, splitAfter: "" } });
  }

  function undo() { dispatch({ type: "undo" }); renameStart.current = null; }
  function redo() { dispatch({ type: "redo" }); renameStart.current = null; }

  function confirmImport() {
    if (confirming.current || !pages.length || pages.some((page) => !page.title.trim() || page.title.trim().length > 180)) return;
    confirming.current = true;
    onImport(pages); close(false);
  }

  const canImport = pages.length > 0 && pages.every((page) => page.title.trim() && page.title.trim().length <= 180);

  return <>
    <button type="button" onClick={() => input.current?.click()} disabled={pending} className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 disabled:opacity-60"><FileUp className="size-4" aria-hidden="true" />{pending ? "Analyzing PDF…" : "Import PDF"}</button>
    <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" aria-label="Choose a PDF to import" onChange={(event) => { void analyze(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    {error ? <p role="alert" className="mt-2 text-sm text-danger-strong">{error}</p> : null}
    {pending ? <p role="status" className="mt-2 flex items-center justify-center gap-2 text-sm text-text-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Analyzing text and logical sections…</p> : null}
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content aria-describedby="pdf-import-description" className="fixed inset-x-2 top-1/2 z-50 grid h-[min(90dvh,56rem)] max-h-[94dvh] -translate-y-1/2 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-3 overflow-hidden rounded-xl bg-background p-4 shadow-xl sm:inset-x-4 sm:p-5 lg:left-1/2 lg:right-auto lg:w-[min(1200px,calc(100vw-2rem))] lg:-translate-x-1/2">
          <header className="relative pr-10"><Dialog.Title className="font-heading text-xl font-bold text-text-primary">Review PDF Import</Dialog.Title><Dialog.Description id="pdf-import-description" className="mt-1 text-sm text-text-muted">Review the proposed logical sections before adding them to this Session&apos;s draft. Nothing is saved until you use the normal Save Draft action.</Dialog.Description><Dialog.Close aria-label="Close PDF import" className="absolute right-0 top-0 grid size-10 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-surface-muted"><X className="size-4" aria-hidden="true" /></Dialog.Close></header>
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex rounded-md border border-border p-1 lg:hidden"><button type="button" aria-pressed={view === "original"} onClick={() => setView("original")} className={`min-h-9 rounded px-3 text-sm font-medium ${view === "original" ? "bg-surface-muted" : ""}`}>Original PDF</button><button type="button" aria-pressed={view === "converted"} onClick={() => setView("converted")} className={`min-h-9 rounded px-3 text-sm font-medium ${view === "converted" ? "bg-surface-muted" : ""}`}>Converted</button></div><div className="ml-auto flex items-center gap-2"><button type="button" onClick={undo} disabled={!history.past.length} aria-label="Undo PDF import review change" className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border px-3 text-sm font-medium focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"><Undo2 className="size-4" aria-hidden="true" />Undo</button><button type="button" onClick={redo} disabled={!history.future.length} aria-label="Redo PDF import review change" className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border px-3 text-sm font-medium focus-visible:bg-surface-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"><Redo2 className="size-4" aria-hidden="true" />Redo</button><p className="text-xs text-text-muted">{analysis?.pageCount} source PDF page{analysis?.pageCount === 1 ? "" : "s"} · {pages.length} proposed section{pages.length === 1 ? "" : "s"}</p></div></div>
          <div className="grid min-h-0 gap-3 overflow-hidden lg:grid-cols-2">
            {analysis?.warnings.length ? <ul role="status" className="col-span-full grid gap-1 rounded-md border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-950">{analysis.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
            <section aria-label="Original PDF" className={`${view === "original" ? "" : "hidden"} min-h-0 overflow-hidden rounded-md border border-border bg-surface-muted lg:block`}>
              {pdfUrl ? <iframe title="Original uploaded PDF" src={pdfUrl} className="h-[48dvh] w-full lg:h-full" /> : null}
            </section>
            <section aria-label="Converted Session Material review" className={`${view === "converted" ? "" : "hidden"} grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden lg:grid`}>
              <nav aria-label="Proposed Session Material sections" className="flex gap-2 overflow-x-auto pb-1">
                {pages.map((page, index) => <button key={page.id} type="button" aria-current={page.id === selected?.id ? "page" : undefined} onClick={() => dispatch({ type: "select", selectedId: page.id })} className={`min-h-10 shrink-0 rounded-md border px-3 py-2 text-left text-sm ${page.id === selected?.id ? "border-text-muted/30 bg-surface-muted" : "border-border bg-white"}`}><span className="block text-[11px] font-semibold uppercase tracking-wide text-brand-secondary">Page {index + 1} · PDF {page.sourcePages.join(", ") || "—"}</span><span className="block max-w-52 truncate font-medium">{page.title || "Untitled"}</span></button>)}
              </nav>
              {selected ? <div className="min-h-0 overflow-y-auto rounded-md border border-border bg-white p-4">
                {selected.warnings.length ? <ul role="status" className="mb-4 grid gap-1 rounded-md border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-950">{selected.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
                <label className="grid gap-1 text-sm font-medium text-text-primary">Page title<input value={selected.title} maxLength={180} aria-invalid={!selected.title.trim() || selected.title.trim().length > 180} onFocus={() => { renameStart.current = history.present; }} onBlur={() => { if (renameStart.current) dispatch({ type: "commit-title", previous: renameStart.current }); renameStart.current = null; }} onChange={(event) => dispatch({ type: "edit-title", pageId: selected.id, title: event.target.value })} className="min-h-11 rounded-md border border-border px-3 text-base" />{!selected.title.trim() ? <span className="text-xs font-normal text-danger-strong">Enter a title before adding imported pages.</span> : selected.title.trim().length > 180 ? <span className="text-xs font-normal text-danger-strong">Page titles must be 180 characters or fewer.</span> : null}</label>
                <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => movePage(-1)} disabled={selectedIndex <= 0} className="min-h-10 rounded-md border border-border px-3 text-sm disabled:opacity-50"><ArrowUp className="mr-1 inline size-4" aria-hidden="true" />Move up</button><button type="button" onClick={() => movePage(1)} disabled={selectedIndex >= pages.length - 1} className="min-h-10 rounded-md border border-border px-3 text-sm disabled:opacity-50"><ArrowDown className="mr-1 inline size-4" aria-hidden="true" />Move down</button><button type="button" onClick={combineNext} disabled={selectedIndex >= pages.length - 1} className="min-h-10 rounded-md border border-border px-3 text-sm disabled:opacity-50">Combine with next</button></div>
                {paragraphs.length > 1 ? <div className="mt-3 grid gap-1"><div className="flex flex-wrap items-center gap-2"><label htmlFor="split-import-page" className="text-sm text-text-muted">Split after</label><Select value={splitAfter} onValueChange={(value) => dispatch({ type: "set-split-after", value })}><SelectTrigger id="split-import-page" className="min-h-10 w-auto min-w-40"><SelectValue placeholder="Choose content block" /></SelectTrigger><SelectContent>{paragraphs.slice(0, -1).map((paragraph, index) => { const after = index + 1; const valid = validSplitPoints.has(after); return <SelectItem key={index} value={String(after)} disabled={!valid}>Content block {after}{valid ? "" : " — would leave a title-only or empty section"}</SelectItem>; })}</SelectContent></Select><button type="button" onClick={splitPage} disabled={!splitAfter || !validSplitPoints.has(Number(splitAfter))} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border px-3 text-sm disabled:opacity-50"><Split className="size-4" aria-hidden="true" />Split</button></div>{validSplitPoints.size === 0 ? <p role="status" className="text-xs text-text-muted">No split point is available: both resulting pages need paragraph or list content.</p> : <p className="text-xs text-text-muted">Title-only or empty split points are disabled.</p>}</div> : null}
                <div className="mt-4 rounded-md bg-white [&_.tiptap]:outline-none [&_.tiptap_p]:my-3 [&_.tiptap_h2]:my-4 [&_.tiptap_h2]:font-heading [&_.tiptap_h2]:text-xl [&_.tiptap_h2]:font-bold [&_.tiptap_h3]:my-3 [&_.tiptap_h3]:font-heading [&_.tiptap_h3]:text-lg [&_.tiptap_h3]:font-semibold [&_.tiptap_ul]:my-3 [&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6 [&_.tiptap_ol]:my-3 [&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6 [&_.tiptap_a]:text-brand-primary [&_.tiptap_a]:underline"><h2 className="font-heading text-xl font-bold text-text-primary">{selected.title || "Untitled Page"}</h2><RichTextReadOnly content={selected.content} /></div>
              </div> : <p className="p-4 text-sm text-text-muted">No sections proposed.</p>}
            </section>
          </div>
          <footer className="flex flex-col-reverse justify-end gap-2 border-t border-border pt-3 sm:flex-row"><Dialog.Close className="min-h-11 rounded-md border border-border px-4 py-2 text-sm font-semibold text-text-primary">Cancel</Dialog.Close><button type="button" onClick={confirmImport} disabled={!canImport} className="min-h-11 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Add {pages.length} {pages.length === 1 ? "Page" : "Pages"} to Draft</button></footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
