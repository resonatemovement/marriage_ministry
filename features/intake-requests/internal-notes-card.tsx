"use client";

import Image from "next/image";
import { ChevronDown, ChevronUp, EllipsisVertical } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card } from "@/components/ui/card";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import {
  createIntakeInternalNote,
  deleteIntakeInternalNote,
  loadMoreIntakeInternalNotes,
  updateIntakeInternalNote,
} from "./internal-note-actions";
import {
  formatIntakeNoteTimestamp,
  intakeNoteRoleLabel,
  noteAuthorInitials,
  noteSaveDisabled,
  type IntakeInternalNote,
  type IntakeInternalNotePage,
} from "./internal-notes-model";

type EditorState =
  | { kind: "add"; body: string; submissionId: string }
  | { kind: "edit"; body: string; originalBody: string; note: IntakeInternalNote }
  | null;

export function InternalNotesCard({ requestId, initialPage }: { requestId: string; initialPage: IntakeInternalNotePage | null }) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialPage?.notes ?? []);
  const [noteCount, setNoteCount] = useState(initialPage?.noteCount ?? 0);
  const [hasMore, setHasMore] = useState(initialPage?.hasMore ?? false);
  const [cursor, setCursor] = useState(initialPage?.cursor ?? null);
  const [editor, setEditor] = useState<EditorState>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IntakeInternalNote | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Reconcile refreshed server note data without touching an in-progress editor draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNotes(initialPage?.notes ?? []);
    setNoteCount(initialPage?.noteCount ?? 0);
    setHasMore(initialPage?.hasMore ?? false);
    setCursor(initialPage?.cursor ?? null);
  }, [initialPage]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 320)}px`;
  }, [editor?.body]);

  function openAddEditor() {
    setEditor({ kind: "add", body: "", submissionId: crypto.randomUUID() });
    setEditorError(null);
  }

  function openEditEditor(note: IntakeInternalNote) {
    setEditor({ kind: "edit", body: note.body, originalBody: note.body, note });
    setEditorError(null);
  }

  function cancelEditor() {
    if (pending) return;
    setEditor(null);
    setEditorError(null);
  }

  function saveNote() {
    if (!editor || pending || noteSaveDisabled(editor.body, editor.kind === "edit" ? editor.originalBody : undefined)) return;
    const currentEditor = editor;
    startTransition(async () => {
      const result = currentEditor.kind === "add"
        ? await createIntakeInternalNote(requestId, currentEditor.body, currentEditor.submissionId)
        : await updateIntakeInternalNote(requestId, currentEditor.note.id, currentEditor.body, currentEditor.note.updatedAt);
      if ("error" in result) {
        setEditorError(result.error);
        return;
      }
      setEditor(null);
      setEditorError(null);
      showSuccessToast(currentEditor.kind === "add" ? "Internal note added." : "Internal note updated.");
      router.refresh();
    });
  }

  function confirmDelete() {
    if (!deleteTarget || pending) return;
    const target = deleteTarget;
    startTransition(async () => {
      const result = await deleteIntakeInternalNote(requestId, target.id);
      if ("error" in result) {
        setDeleteError(result.error);
        showErrorToast(result.error);
        return;
      }
      setNotes((current) => current.filter((note) => note.id !== target.id));
      setNoteCount((current) => Math.max(0, current - 1));
      setDeleteTarget(null);
      setDeleteError(null);
      showSuccessToast("Internal note deleted.");
      router.refresh();
    });
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    const result = await loadMoreIntakeInternalNotes(requestId, cursor);
    if ("error" in result) {
      setLoadError(result.error ?? "Unable to load more Intake notes.");
    } else {
      setNotes((current) => {
        const known = new Set(current.map((note) => note.id));
        return [...current, ...result.page.notes.filter((note) => !known.has(note.id))];
      });
      setNoteCount(result.page.noteCount);
      setHasMore(result.page.hasMore);
      setCursor(result.page.cursor);
    }
    setLoadingMore(false);
  }

  return (
    <Card className="p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg font-bold">Internal Notes</h2>
          <span className="text-sm text-text-muted">{noteCount} {noteCount === 1 ? "note" : "notes"}</span>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-text-muted">Staff only</span>
        </div>
        <button
          type="button"
          disabled={Boolean(editor) || pending || !initialPage}
          onClick={openAddEditor}
          className="min-h-9 rounded-md border border-border bg-white px-3 py-1.5 text-sm font-semibold text-text-primary transition hover:bg-surface-muted focus-visible:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add Note
        </button>
      </header>

      {!initialPage ? <p role="alert" className="mt-4 text-sm text-danger-strong">Internal Notes are unavailable. Refresh the page and try again.</p> : null}

      {editor ? <div className="mt-4 rounded-md border border-border bg-surface-muted p-4">
        <label htmlFor="intake-internal-note-editor" className="mb-2 block text-sm font-semibold">{editor.kind === "add" ? "Add an internal note" : "Edit internal note"}</label>
        <textarea
          ref={textareaRef}
          id="intake-internal-note-editor"
          value={editor.body}
          onChange={(event) => setEditor((current) => current ? { ...current, body: event.target.value } : current)}
          maxLength={10000}
          rows={3}
          autoFocus
          placeholder="Write a note for authorized staff…"
          disabled={pending}
          className="max-h-80 min-h-24 w-full resize-none overflow-y-auto rounded-md border border-border bg-white px-3 py-2 text-base text-text-primary outline-none focus-visible:border-brand-secondary focus-visible:ring-2 focus-visible:ring-brand-secondary/20 disabled:opacity-60"
        />
        {editorError ? <p role="alert" className="mt-2 text-sm text-danger-strong">{editorError}</p> : null}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={pending} onClick={cancelEditor} className="min-h-9 rounded-md px-3 py-1.5 text-sm font-semibold text-text-muted hover:bg-white focus-visible:bg-surface-muted disabled:opacity-50">Cancel</button>
          <button
            type="button"
            disabled={pending || noteSaveDisabled(editor.body, editor.kind === "edit" ? editor.originalBody : undefined)}
            onClick={saveNote}
            className="min-h-9 rounded-md bg-brand-primary px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-primary/90 focus-visible:bg-brand-primary/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Saving…" : editor.kind === "add" ? "Save Note" : "Save Changes"}
          </button>
        </div>
      </div> : null}

      {initialPage && notes.length === 0 ? <p className="mt-4 text-sm text-text-muted">No internal notes yet.</p> : null}
      {notes.length ? <ol className="mt-3 divide-y divide-border">
        {notes.map((note) => <li key={note.id} className="py-4 first:pt-1 last:pb-0">
          <article>
            <div className="flex items-start gap-3">
              <AuthorAvatar note={note} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{note.authorName}</p>
                    <p className="text-xs text-text-muted">{intakeNoteRoleLabel(note.authorRole)} · <LocalNoteTimestamp value={note.createdAt} />{note.editedAt ? <span className="ml-2 font-medium">Edited <LocalNoteTimestamp value={note.editedAt} /></span> : null}</p>
                  </div>
                  {note.canEdit || note.canDelete ? <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" aria-label={`Actions for note by ${note.authorName}`} className="grid size-9 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary focus-visible:bg-surface-muted">
                        <EllipsisVertical className="size-4" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {note.canEdit ? <DropdownMenuItem onSelect={() => openEditEditor(note)}>Edit</DropdownMenuItem> : null}
                      {note.canDelete ? <DropdownMenuItem variant="destructive" onSelect={() => { setDeleteTarget(note); setDeleteError(null); }}>Delete</DropdownMenuItem> : null}
                    </DropdownMenuContent>
                  </DropdownMenu> : null}
                </div>
                <NoteBody body={note.body} />
              </div>
            </div>
          </article>
        </li>)}
      </ol> : null}

      {loadError ? <p role="alert" className="mt-3 text-sm text-danger-strong">{loadError}</p> : null}
      {initialPage && hasMore ? <button type="button" disabled={loadingMore} onClick={loadMore} className="mt-4 min-h-9 rounded-md border border-border bg-white px-3 py-1.5 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted disabled:cursor-wait disabled:opacity-50">{loadingMore ? "Loading…" : "Load more"}</button> : null}

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !pending) { setDeleteTarget(null); setDeleteError(null); } }}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this internal note?</AlertDialogTitle>
            <AlertDialogDescription>The note will be removed from the Intake view. Its audit revision will be retained.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? <p role="alert" className="mt-3 text-sm text-danger-strong">{deleteError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); confirmDelete(); }}>{pending ? "Deleting…" : "Delete Note"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function AuthorAvatar({ note }: { note: IntakeInternalNote }) {
  return <span role="img" className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-sidebar-accent text-xs font-bold text-sidebar-active" aria-label={`${note.authorName} profile`}>
    {note.authorPhotoUrl ? <Image src={note.authorPhotoUrl} alt="" width={40} height={40} unoptimized className="size-full object-cover" /> : noteAuthorInitials(note.authorName)}
  </span>;
}

function LocalNoteTimestamp({ value }: { value: string }) {
  const [text, setText] = useState(() => formatIntakeNoteTimestamp(value, "UTC"));

  useEffect(() => {
    // Switch from deterministic SSR text to the viewer's local timezone after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(formatIntakeNoteTimestamp(value));
  }, [value]);

  return <time dateTime={value}>{text}</time>;
}

function NoteBody({ body }: { body: string }) {
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const measurementRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const element = measurementRef.current;
    if (!element) return;
    const measure = () => setCanExpand(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [body]);

  return <div className="relative mt-2">
    <p className={`whitespace-pre-wrap break-words text-sm leading-5 ${expanded ? "" : "line-clamp-4"}`}>{body}</p>
    <p ref={measurementRef} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-0 top-0 h-auto max-h-[5rem] overflow-hidden whitespace-pre-wrap break-words text-sm leading-5 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:4]">{body}</p>
    {canExpand ? <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-secondary underline underline-offset-2 focus-visible:bg-surface-muted">{expanded ? <>Show less <ChevronUp aria-hidden="true" className="size-3.5" /></> : <>Show more <ChevronDown aria-hidden="true" className="size-3.5" /></>}</button> : null}
  </div>;
}
