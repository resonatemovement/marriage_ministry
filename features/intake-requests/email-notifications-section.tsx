"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Send } from "lucide-react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { formatMeetingNotificationTime } from "@/features/counseling-sessions/meeting-date-time";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { sendIntakeEmailNotification } from "./email-notification-actions";
import { intakeDeliveryStatusLabel as deliveryStatus } from "./email-notification-presentation";
import type { IntakeEmailAttempt, IntakeEmailRecipient } from "./email-notification-data";

export function IntakeEmailNotificationsSection({ requestId, recipients, group }: { requestId: string; recipients: IntakeEmailRecipient[]; group: "couple" | "staff" }) {
  const router = useRouter();
  const [selected, setSelected] = useState<IntakeEmailRecipient | null>(null);
  const [historyRecipient, setHistoryRecipient] = useState<IntakeEmailRecipient | null>(null);
  const [pending, startTransition] = useTransition();
  const rows = recipients.filter((recipient) => group === "staff" ? recipient.kind === "staff" : recipient.kind !== "staff");

  function confirmSend() {
    if (!selected || !selected.eligible || pending) return;
    const recipient = selected;
    startTransition(async () => {
      const result = await sendIntakeEmailNotification({ requestId, recipientKind: recipient.kind, staffProfileId: recipient.staffProfileId });
      if ("error" in result) showErrorToast(result.error);
      else showSuccessToast("The email provider accepted the message. Delivery is not yet confirmed.");
      setSelected(null);
      router.refresh();
    });
  }

  return <div>
    {rows.length ? <ul className="divide-y divide-border">{rows.map((recipient) => <RecipientRow key={recipient.key} recipient={recipient} pending={pending} onSend={() => setSelected(recipient)} onHistory={() => setHistoryRecipient((current) => current?.key === recipient.key ? null : recipient)} expanded={historyRecipient?.key === recipient.key} />)}</ul> : <p className="text-sm text-text-muted">{group === "couple" ? "Requester and partner receipt details are unavailable." : "No staff notification attempts or currently eligible recipients are available."}</p>}
    <AlertDialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !pending) setSelected(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{selected?.attempts.length ? selected.kind === "staff" ? "Resend this staff notification email?" : "Resend this Couple receipt email?" : selected?.kind === "staff" ? "Send this staff notification email?" : "Send this Couple receipt email?"}</AlertDialogTitle>
          <AlertDialogDescription>{selected ? `A new email attempt will be recorded for ${selected.label} at ${selected.email}. Previous delivery history will be preserved.` : "Confirm the email attempt."}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction className="bg-brand-primary hover:bg-brand-primary/90" disabled={pending || !selected?.eligible} onClick={(event) => { event.preventDefault(); confirmSend(); }}>{pending ? "Sending…" : selected?.attempts.length ? "Resend Email" : "Send Email"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}

function RecipientRow({ recipient, pending, onSend, onHistory, expanded }: { recipient: IntakeEmailRecipient; pending: boolean; onSend: () => void; onHistory: () => void; expanded: boolean }) {
  const latest = recipient.attempts.at(-1);
  const status = latest ? deliveryStatus(latest.status, latest.errorCategory) : "Not sent";
  return <li className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 py-3 md:grid-cols-[minmax(14rem,1fr)_16rem] md:items-center">
    <div className="min-w-0">
      <p className="break-words text-sm font-medium text-text-primary">{recipient.label}</p>
      <p className="mt-0.5 min-w-0 break-words text-xs text-text-muted">{recipient.email}</p>
      {!recipient.eligible ? <p className="mt-1 text-xs text-text-muted">Not currently eligible or no valid email address; previous attempts are retained.</p> : null}
      {latest?.status === "suppressed" ? <p className="mt-1 text-xs text-text-muted">The provider marked this attempt as suppressed. Check the provider suppression status before retrying; future delivery is not guaranteed.</p> : null}
    </div>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 md:justify-end">
      <div className="min-w-0 text-xs md:text-right">
        <p className="font-medium text-text-primary">{status}</p>
        <p className="text-text-muted">{latest ? formatMeetingNotificationTime(latest.createdAt) : "No attempt recorded"}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {recipient.attempts.length ? <button type="button" onClick={onHistory} className="min-h-9 cursor-pointer text-xs font-semibold text-brand-secondary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "View"} email history for ${recipient.label}`}>{expanded ? "Hide History" : "View History"}</button> : null}
        {recipient.eligible ? <button type="button" onClick={onSend} disabled={pending} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-white px-2.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-50" aria-label={`${recipient.attempts.length ? "Resend" : "Send"} ${recipient.kind === "staff" ? "staff notification" : "Couple receipt"} email to ${recipient.label}`}><Send className="size-3.5" aria-hidden="true" />{recipient.kind === "staff" ? recipient.attempts.length ? "Resend Notification" : "Send Notification" : recipient.attempts.length ? "Resend Receipt" : "Send Receipt"}</button> : null}
      </div>
    </div>
    {expanded ? <ol className="grid gap-3 border-t border-border pt-3 md:col-span-2" aria-label={`Email history for ${recipient.label}`}>{[...recipient.attempts].reverse().map((attempt) => <AttemptDetails key={attempt.id} attempt={attempt} />)}</ol> : null}
  </li>;
}

function AttemptDetails({ attempt }: { attempt: IntakeEmailAttempt }) {
  return <li className="grid gap-1 text-sm">
    <p className="font-semibold text-text-primary">Attempt {attempt.attemptNumber}: {deliveryStatus(attempt.status, attempt.errorCategory)}</p>
    {attempt.errorCategory ? <p className="text-xs text-text-muted">Reason: {attempt.errorCategory.replaceAll("_", " ")}</p> : null}
    <p className="text-xs text-text-muted">{formatMeetingNotificationTime(attempt.createdAt)}</p>
  </li>;
}
