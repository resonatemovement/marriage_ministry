"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Send } from "lucide-react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ResendInvitationButton } from "@/features/people/resend-invitation-button";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { sendIntakeRequestInvite } from "./status-actions";
import type { IntakePerson } from "./types";
import type { IntakeCoupleInvitationStatus } from "./couple-invitation-data";

type Partner = Pick<IntakePerson, "id" | "firstName" | "lastName">;
type Props = {
  requestId: string;
  status: string;
  hasInvitedCouple: boolean;
  people: Partner[];
  invitations: IntakeCoupleInvitationStatus[] | null;
};

export function CoupleAccountInvitationsSection({ requestId, status, hasInvitedCouple, people, invitations }: Props) {
  const router = useRouter();
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [pending, startTransition] = useTransition();
  const canCreate = status === "under_review" && !hasInvitedCouple;

  function createInvitations() {
    if (!canCreate || pending) return;
    startTransition(async () => {
      const result = await sendIntakeRequestInvite(requestId);
      if ("error" in result) showErrorToast(result.error);
      else if (result.delivery === "partial") showErrorToast("Couple invitations were created, but one or more email deliveries need a retry in People.");
      else if (result.delivery === "complete") showSuccessToast("Couple invitations were created and email delivery was initiated.");
      else showSuccessToast("Couple invitations already exist. Their current status will be refreshed.");
      setConfirmCreate(false);
      router.refresh();
    });
  }

  return <div>
    {!hasInvitedCouple ? <div>
      <p className="text-sm text-text-muted">No Couple account invitations have been created.</p>
      {canCreate ? <button type="button" onClick={() => setConfirmCreate(true)} disabled={pending} className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-primary/90 disabled:opacity-60"><Send className="size-4" aria-hidden="true" />Create Couple Invitations</button> : <p className="mt-2 text-xs text-text-muted">Complete the request review before creating Couple invitations.</p>}
    </div> : invitations === null ? <p className="text-sm text-text-muted">Invitation status is unavailable. Refresh the page or manage invitations from People.</p> : <ul className="divide-y divide-border">{people.map((person) => {
      const invitation = invitations.find((item) => item.personId === person.id);
      const name = [person.firstName, person.lastName].filter(Boolean).join(" ") || "Partner";
      return <li key={person.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
        <div className="min-w-0"><p className="break-words text-sm font-medium">{name}</p><p className="mt-0.5 text-xs font-semibold text-text-primary">{invitation?.status === "unavailable" || !invitation ? "Unavailable" : invitation.status[0]!.toUpperCase() + invitation.status.slice(1)}</p></div>
        {invitation?.status === "pending" && invitation.invitationId ? <ResendInvitationButton invitationId={invitation.invitationId} label="Resend Invitation" className="shrink-0" /> : null}
      </li>;
    })}</ul>}
    <AlertDialog open={confirmCreate} onOpenChange={(open) => { if (!pending) setConfirmCreate(open); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Create Couple account invitations?</AlertDialogTitle><AlertDialogDescription>This creates one invitation for each partner and starts their account activation emails. Existing Intake receipt emails are managed separately.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel><AlertDialogAction className="bg-brand-primary hover:bg-brand-primary/90" disabled={pending || !canCreate} onClick={(event) => { event.preventDefault(); createInvitations(); }}>{pending ? "Creating…" : "Create Invitations"}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
