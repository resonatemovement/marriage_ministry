"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PageNavigation } from "@/components/shared/page-navigation";
import { RichTextEditor, RichTextReadOnly } from "./rich-text-editor";
import { SessionMaterialPdfImport } from "./pdf-import/import-dialog";
import type { ImportedPdfPage } from "./pdf-import/types";
import { reorderCounselorMaterialPage, type CounselorMaterialPage, type CounselorMaterialState } from "./counselor-material-model";

export function CounselorMaterialEditor({ state, onChange, archived }: { state: CounselorMaterialState; onChange: (state: CounselorMaterialState) => void; archived: boolean }) {
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const selected = state.pages.find((page) => page.id === selectedPageId) ?? state.pages[0] ?? null;

  function changePage(pageId: string, update: (page: CounselorMaterialPage) => CounselorMaterialPage) {
    onChange({ ...state, pages: state.pages.map((page) => page.id === pageId ? update(page) : page) });
  }

  function addPage(page: CounselorMaterialPage) {
    onChange({ ...state, pages: [...state.pages, page] });
    setSelectedPageId(page.id);
  }

  function importPages(imported: ImportedPdfPage[]) {
    const next = imported.map(({ id, title, content }) => ({ id, title, richTextContent: content }));
    onChange({ ...state, pages: [...state.pages, ...next] });
    setSelectedPageId(next[0]?.id ?? null);
  }

  function deleteSelectedPage() {
    if (!selected || deleteText !== "DELETE") return;
    const index = state.pages.findIndex((page) => page.id === selected.id);
    const pages = state.pages.filter((page) => page.id !== selected.id);
    onChange({ ...state, pages });
    setSelectedPageId(pages[Math.min(index, pages.length - 1)]?.id ?? null);
    setDeleteOpen(false);
    setDeleteText("");
  }

  return <section className="mt-6 grid gap-8" aria-labelledby="counselor-material-heading">
    <header><h2 id="counselor-material-heading" className="font-heading text-xl font-bold text-text-primary">Counselor Material</h2><p className="mt-1 text-sm text-text-muted">Create private Session resources for assigned Counselors.</p></header>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <PageNavigation ariaLabel="Counselor Material Pages" pages={state.pages.map(({ id, title }) => ({ id, title: title.trim() || "Untitled Page" }))} selectedPageId={selected?.id} emptyMessage="No Pages yet."
        onSelect={setSelectedPageId} onAddPage={!archived ? () => addPage({ id: crypto.randomUUID(), title: "", richTextContent: { type: "doc", content: [{ type: "paragraph" }] } }) : undefined}
        footerAction={!archived ? <SessionMaterialPdfImport onImport={importPages} /> : undefined} />
      <section aria-label="Selected Counselor Material page editor" className="min-w-0 rounded-lg border border-border bg-surface-muted/30 p-4 sm:p-5">
        {selected ? <>
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-medium text-text-primary">Page title
              <input value={selected.title} onChange={(event) => changePage(selected.id, (page) => ({ ...page, title: event.target.value }))} maxLength={180} disabled={archived} className="min-h-11 rounded-md border border-border bg-white px-3 text-base font-normal text-text-primary" />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex flex-wrap gap-2"><button type="button" onClick={() => onChange({ ...state, pages: reorderCounselorMaterialPage(state.pages, selected.id, -1) })} disabled={archived || state.pages[0]?.id === selected.id} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border bg-white px-3 text-sm font-semibold text-text-primary disabled:cursor-not-allowed disabled:opacity-50"><ArrowUp className="size-4" aria-hidden="true" />Move up</button><button type="button" onClick={() => onChange({ ...state, pages: reorderCounselorMaterialPage(state.pages, selected.id, 1) })} disabled={archived || state.pages.at(-1)?.id === selected.id} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border bg-white px-3 text-sm font-semibold text-text-primary disabled:cursor-not-allowed disabled:opacity-50"><ArrowDown className="size-4" aria-hidden="true" />Move down</button></div>
              <button type="button" onClick={() => setDeleteOpen(true)} disabled={archived} className="inline-flex min-h-10 items-center gap-1 rounded-md px-3 text-sm font-semibold text-danger-strong hover:bg-danger-soft disabled:opacity-50"><Trash2 className="size-4" aria-hidden="true" />Delete Page</button>
            </div>
            <div><p className="mb-2 text-sm font-semibold text-text-primary">Page content</p><RichTextEditor content={selected.richTextContent} onChange={(content) => changePage(selected.id, (page) => ({ ...page, richTextContent: content }))} enableSmallText /></div>
          </div>
        </> : <><h3 className="font-heading text-lg font-bold text-text-primary">Counselor Material Page</h3><p className="mt-4 rounded-md border border-dashed border-border p-5 text-sm text-text-muted">Add a page to begin building Counselor Material.</p></>}
      </section>
    </div>
    <AlertDialog open={deleteOpen} onOpenChange={(open) => { setDeleteOpen(open); if (!open) setDeleteText(""); }}>
      <AlertDialogContent aria-describedby="counselor-page-delete-description">
        <AlertDialogHeader><AlertDialogTitle>Delete Counselor Material page?</AlertDialogTitle><AlertDialogDescription id="counselor-page-delete-description">“{selected?.title.trim() || "Untitled Page"}” will be removed from this draft when saved. Published Counselor Material and existing case-session snapshots will remain unchanged. Type DELETE to confirm.</AlertDialogDescription></AlertDialogHeader>
        <label className="mt-4 grid gap-1.5 text-sm font-medium text-text-primary">Confirmation<input autoComplete="off" value={deleteText} onChange={(event) => setDeleteText(event.target.value)} className="min-h-11 rounded-md border border-border px-3 text-base" /></label>
        <AlertDialogFooter><AlertDialogCancel onClick={() => setDeleteText("")}>Cancel</AlertDialogCancel><AlertDialogAction disabled={deleteText !== "DELETE"} onClick={(event) => { event.preventDefault(); deleteSelectedPage(); }}>Delete Page</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}

export function CounselorMaterialPagesView({ pages, emptyMessage = "No Counselor Material was published when this Session was activated." }: { pages: CounselorMaterialPage[]; emptyMessage?: string }) {
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const selected = pages.find((page) => page.id === selectedPageId) ?? pages[0] ?? null;
  if (!pages.length) return <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">{emptyMessage}</p>;
  return <div className="grid min-w-0 gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
    <PageNavigation ariaLabel="Counselor Material Pages" pages={pages.map(({ id, title }) => ({ id, title }))} selectedPageId={selected?.id} emptyMessage="No Pages." onSelect={setSelectedPageId} />
    <section className="min-w-0 rounded-lg border border-border bg-white p-4 sm:p-5" aria-label={selected?.title || "Counselor Material page"}>
      {selected ? <><p className="mb-3 text-sm font-medium text-text-muted">Page {pages.findIndex((page) => page.id === selected.id) + 1} of {pages.length}</p>{selected.title.trim() ? <h2 className="font-heading mb-3 text-xl font-bold text-text-primary">{selected.title}</h2> : null}<CounselorMaterialReadOnly content={selected.richTextContent} /></> : null}
    </section>
  </div>;
}

function CounselorMaterialReadOnly({ content }: { content: Record<string, unknown> }) {
  return <RichTextReadOnly content={content} />;
}
