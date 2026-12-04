"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { focusFirstDialogTextField } from "@/components/ui/dialog-focus";
import { isDeleteConfirmation } from "./destructive-confirmation";

type DestructiveConfirmationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  resourceLabel?: string;
  resourceName?: string;
  warning?: string;
  confirmLabel?: string;
  pending?: boolean;
  onConfirm: (confirmation: string) => void | Promise<void>;
};

/** Shared typed-DELETE confirmation UI. Callers retain ownership of eligibility and deletion behavior. */
export function DestructiveConfirmationDialog({
  open, onOpenChange, title, description, resourceLabel, resourceName, warning,
  confirmLabel = "Delete", pending = false, onConfirm,
}: DestructiveConfirmationDialogProps) {
  const [confirmationState, setConfirmationState] = useState({ resourceName, value: "" });
  const inputId = useId();
  const confirmation = confirmationState.resourceName === resourceName ? confirmationState.value : "";

  function changeOpen(next: boolean) {
    if (pending && !next) return;
    setConfirmationState({ resourceName, value: "" });
    onOpenChange(next);
  }

  const hasResource = Boolean(resourceLabel && resourceName !== undefined);

  return <Dialog.Root modal open={open} onOpenChange={changeOpen}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Dialog.Content
        aria-describedby={`${inputId}-description`}
        onOpenAutoFocus={focusFirstDialogTextField}
        className="fixed inset-x-3 top-1/2 z-50 flex max-h-[90dvh] -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-background shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(450px,calc(100vw-2rem))] sm:-translate-x-1/2"
      >
        <header className="relative shrink-0 border-b border-border px-4 py-3 pr-12 sm:px-5">
          <Dialog.Title className="font-heading text-lg font-bold text-text-primary">{title}</Dialog.Title>
          <Dialog.Description id={`${inputId}-description`} className="mt-0.5 text-sm leading-relaxed text-text-muted">{description}</Dialog.Description>
          <Dialog.Close aria-label={`Close ${title} dialog`} disabled={pending} className="absolute right-3 top-3 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent disabled:opacity-50"><X className="size-4" aria-hidden="true" /></Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {hasResource ? <section className="min-w-0 rounded-md bg-surface-muted/60 p-2.5" aria-label={resourceLabel}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{resourceLabel}</p>
            <p className="mt-0.5 break-words text-sm font-semibold text-text-primary">{resourceName}</p>
          </section> : null}
          {warning ? <p className="text-sm leading-normal text-text-muted">{warning}</p> : null}
          <label htmlFor={inputId} className="block text-sm font-semibold text-text-primary">
            <span className="mb-1.5 block sm:whitespace-nowrap">Type <span className="font-mono font-bold text-danger-strong">DELETE</span> to confirm</span>
            <input id={inputId} autoComplete="off" autoCapitalize="off" spellCheck={false} value={confirmation} onChange={(event) => setConfirmationState({ resourceName, value: event.target.value })} disabled={pending} className="min-h-10 w-full rounded-md border border-border bg-white px-3 py-2 text-base font-normal text-text-primary focus-visible:bg-sidebar-accent sm:text-sm" />
          </label>
        </div>
        <footer className="flex shrink-0 flex-col-reverse justify-end gap-2 border-t border-border px-4 py-3 sm:flex-row sm:px-4">
          <button type="button" onClick={() => changeOpen(false)} disabled={pending} className="min-h-10 w-full rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none disabled:opacity-50 sm:w-auto">Cancel</button>
          <button type="button" onClick={() => void onConfirm(confirmation)} disabled={!isDeleteConfirmation(confirmation) || pending} className="min-h-10 w-full rounded-md bg-danger-strong px-4 py-2 text-sm font-semibold text-white hover:bg-danger-strong/90 focus-visible:bg-danger-strong/80 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{pending ? "Working…" : confirmLabel}</button>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
