"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Dialog } from "radix-ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, X } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { SessionSummary } from "./types";
import { getHomeworkMoveDestination, moveSessionBuilderContent, type HomeworkMoveDestination, type MoveContentInput } from "./move-content-actions";
import { announceSessionBuilderContentMoved, hasUnsavedSessionBuilderChangesInOtherTab } from "./dirty-registry";
import { showErrorToast, showSuccessToastWithAction } from "@/lib/toast";
import { sessionBuilderHref, sessionMoveFeedback } from "./move-notification";

type MoveKind = MoveContentInput["kind"];

export type MoveToSessionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessions: SessionSummary[];
  sourceSession: SessionSummary;
  kind: MoveKind;
  itemId: string;
  itemLabel: string;
  sourceItemTitle?: string;
  sourceItemType?: "page" | "video_link" | "resource";
  sourceVersionId?: string | null;
  sourceVersionUpdatedAt?: string | null;
  sourceIsReady: boolean;
  sourceHasUnsavedChanges: boolean;
  sourceBlockedMessage?: string;
  onMoved: () => void;
};

export function MoveToSessionMenuItem({ onOpen }: { onOpen: () => void }) {
  return <DropdownMenuItem onSelect={onOpen}>Move to Session</DropdownMenuItem>;
}

export function MoveToSessionDialog({ open, onOpenChange, sessions, sourceSession, kind, itemId, itemLabel, sourceItemTitle, sourceItemType,
  sourceVersionId, sourceVersionUpdatedAt, sourceIsReady, sourceHasUnsavedChanges, sourceBlockedMessage, onMoved,
}: MoveToSessionDialogProps) {
  const router = useRouter();
  const isSessionMaterial = kind === "session_material_page" || kind === "session_material_resource";
  const destinations = sessions.filter((session) => session.id !== sourceSession.id && session.status !== "archived"
    && (!isSessionMaterial || session.status === "draft"));
  const [destinationId, setDestinationId] = useState("");
  const [destinationLookup, setDestinationLookup] = useState<{ sessionId: string; value: HomeworkMoveDestination | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [pending, startTransition] = useTransition();
  const moveStarted = useRef(false);
  const destination = destinations.find((session) => session.id === destinationId);
  const isHomeworkPage = kind === "homework_page";
  const isSessionMaterialPage = kind === "session_material_page";
  const materialItemType = isHomeworkPage ? "page" : isSessionMaterialPage ? "page" : sourceItemType ?? "resource";
  const needsHomework = isHomeworkPage;
  const dialogTitle = isHomeworkPage ? "Move Homework Page"
    : materialItemType === "page" ? "Move Session Material Page"
      : materialItemType === "video_link" ? "Move Video / Link" : "Move Resource";
  const supportingText = isHomeworkPage
    ? "Move this page and all its content to another Session."
    : materialItemType === "page"
      ? "Move this page and its content to another Draft Session."
      : materialItemType === "video_link"
        ? "Move this Video / Link to another Draft Session."
        : "Move this resource to another Draft Session.";
  const sourceItemTypeLabel = materialItemType === "page" ? "Page" : materialItemType === "video_link" ? "Video / Link" : "Resource";
  const itemHeading = sourceItemTitle ?? itemLabel;
  const destinationLoaded = Boolean(destinationId && destinationLookup?.sessionId === destinationId);
  const destinationHomework = destinationLoaded ? destinationLookup?.value ?? null : null;

  useEffect(() => {
    if (!open || !needsHomework || !destinationId) return;
    let current = true;
    getHomeworkMoveDestination(destinationId).then((result) => {
      if (!current) return;
      setDestinationLookup({ sessionId: destinationId, value: result });
    }).catch(() => {
      if (!current) return;
      setDestinationLookup({ sessionId: destinationId, value: null });
    });
    return () => { current = false; };
  }, [open, needsHomework, destinationId]);

  function move() {
    if (!destination || !sourceIsReady || pending || moveStarted.current || success) return;
    const dirtyInAnotherTab = hasUnsavedSessionBuilderChangesInOtherTab(destination.id);
    if (dirtyInAnotherTab !== false) {
      setError(dirtyInAnotherTab === null
        ? "This browser could not verify other Session Builder tabs. Close or save other Session Builder edits, then try again."
        : "Save or discard unsaved changes in the destination Session Builder tab before moving content.");
      return;
    }
    if (needsHomework && (!destinationLoaded || !destinationHomework)) return;
    const input: MoveContentInput = {
      sourceSessionId: sourceSession.id,
      destinationSessionId: destination.id,
      kind,
      itemId,
      sourceSessionUpdatedAt: sourceSession.updatedAt,
      sourceHomeworkVersionId: sourceVersionId,
      sourceHomeworkUpdatedAt: sourceVersionUpdatedAt,
      destinationHomeworkVersionId: destinationHomework?.versionId ?? null,
      destinationHomeworkUpdatedAt: destinationHomework?.updatedAt ?? null,
      destinationSessionUpdatedAt: destination.updatedAt,
    };
    setError(null);
    moveStarted.current = true;
    startTransition(async () => {
      try {
        const result = await moveSessionBuilderContent(input);
        if (!result.ok) {
          moveStarted.current = false;
          setError(result.error);
          showErrorToast(result.error);
          return;
        }
        const feedback = sessionMoveFeedback(kind, itemLabel, sourceSession, destination);
        showSuccessToastWithAction(
          feedback.title,
          feedback.description,
          "Open Session",
          () => router.push(feedback.destinationHref),
        );
        setSuccess(true);
        onMoved();
        announceSessionBuilderContentMoved([sourceSession.id, destination.id]);
      } catch {
        moveStarted.current = false;
        const safeError = "The content could not be moved. Reload both Sessions and try again.";
        setError(safeError);
        showErrorToast(safeError);
      }
    });
  }

  const canMove = Boolean(destination && sourceIsReady && !pending && (!needsHomework || (destinationLoaded && destinationHomework)));
  const destinationHref = destination ? sessionBuilderHref(destination.id, kind) : "/session-builder";

  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Dialog.Content className="fixed inset-x-3 top-1/2 z-50 grid max-h-[90dvh] -translate-y-1/2 gap-3 overflow-y-auto rounded-xl bg-background p-5 shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(560px,calc(100vw-2rem))] sm:-translate-x-1/2">
        <div className="relative pr-10">
          <Dialog.Title className="font-heading text-lg font-bold text-text-primary">{dialogTitle}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm leading-relaxed text-text-muted">{supportingText}</Dialog.Description>
          <Dialog.Close aria-label={`Close ${dialogTitle} dialog`} className="absolute right-0 top-0 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent"><X className="size-4" aria-hidden="true" /></Dialog.Close>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-3 rounded-md bg-surface-muted/60 p-3 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Current Session</p>
            <p className="mt-1 break-words text-sm font-medium text-text-primary">Session {sourceSession.curriculumNumber} — {sourceSession.title}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{sourceItemTypeLabel} to move</p>
            <p className="mt-1 break-words text-sm font-medium text-text-primary">{itemHeading}</p>
          </div>
          {isHomeworkPage || isSessionMaterialPage ? <p className="col-span-full text-xs text-text-muted">Includes {isHomeworkPage ? "all questions and content blocks" : "all authored page content"}.</p> : null}
        </div>
        {sourceHasUnsavedChanges ? <p role="status" className="flex min-w-0 items-start gap-2 rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-sm leading-snug text-amber-950"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{isHomeworkPage ? "Save or discard your unsaved changes before moving this page." : "Save or discard your unsaved changes before moving this content."}</span></p>
          : !sourceIsReady ? <p role="status" className="text-sm text-text-muted">{sourceBlockedMessage ?? "This content is not available to move from the current Session."}</p> : null}
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-text-primary">Destination Session
          <Select value={destinationId} onValueChange={(value) => {
            setDestinationId(value);
            setDestinationLookup(null);
            setError(null);
          }}>
            <SelectTrigger aria-label="Destination Session"><SelectValue placeholder="Select a Session" /></SelectTrigger>
            <SelectContent>{destinations.map((session) => <SelectItem key={session.id} value={session.id}>Session {session.curriculumNumber}: {session.title}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        {destinations.length === 0 ? <p className="text-sm text-text-muted">{isSessionMaterial ? "No other Draft Sessions are available." : "No other eligible Sessions are available."}</p> : null}
        {needsHomework && destinationId ? !destinationLoaded ? <p role="status" className="text-sm text-text-muted">Loading editable Homework…</p>
          : !destinationHomework ? <p role="alert" className="text-sm text-danger-strong">Editable Homework could not be loaded. Reload this Session and try again.</p>
            : null : null}
        {error ? <p role="alert" className="text-sm text-danger-strong">{error}</p> : null}
        <p className="text-xs leading-relaxed text-text-muted">{isHomeworkPage
          ? "Previously published Homework and Couple answers will remain unchanged."
          : "Published Session Materials and Couple snapshots will remain unchanged."}</p>
        {success ? <div role="status" className="grid gap-3 rounded-md border border-brand-primary/30 bg-brand-primary/5 p-3 text-sm"><p>Moved successfully to Session {destination?.curriculumNumber}: {destination?.title}.</p><Link href={destinationHref} className="inline-flex min-h-10 w-fit items-center gap-2 rounded-md px-3 font-semibold text-brand-primary hover:bg-surface-muted">Open destination Session <ArrowRight className="size-4" aria-hidden="true" /></Link></div> : null}
        <div className="flex flex-col justify-end gap-2 border-t border-border pt-3 sm:flex-row">
          {success ? <Dialog.Close className="min-h-10 w-full rounded-md px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none sm:w-auto">Done</Dialog.Close> : <>
            <Dialog.Close disabled={pending} className="min-h-10 w-full rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none disabled:opacity-50 sm:w-auto">Cancel</Dialog.Close>
            <button type="button" onClick={move} disabled={!canMove} className="min-h-10 w-full rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:bg-brand-primary/90 focus-visible:bg-brand-primary/80 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{pending ? "Moving…" : isHomeworkPage ? "Move Page" : "Move"}</button>
          </>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
