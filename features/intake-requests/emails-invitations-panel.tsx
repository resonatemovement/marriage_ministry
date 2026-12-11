"use client";

import { useState } from "react";
import { Mail } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsListViewport, TabsTrigger } from "@/components/ui/tabs";

import { CoupleAccountInvitationsSection } from "./couple-account-invitations-section";
import { IntakeEmailNotificationsSection } from "./email-notifications-section";
import { deliverySummary, invitationSummary } from "./email-notification-presentation";
import type { IntakeEmailRecipient } from "./email-notification-data";
import type { IntakeCoupleInvitationStatus } from "./couple-invitation-data";
import type { IntakePerson } from "./types";

type Tab = "receipts" | "staff" | "invitations";
type Props = {
  requestId: string;
  coupleName: string;
  recipients: IntakeEmailRecipient[];
  status: string;
  hasInvitedCouple: boolean;
  people: Pick<IntakePerson, "id" | "firstName" | "lastName">[];
  invitations: IntakeCoupleInvitationStatus[] | null;
  canInvite: boolean;
};

export function EmailsInvitationsPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("receipts");
  const coupleRecipients = props.recipients.filter((recipient) => recipient.kind !== "staff");
  const staffRecipients = props.recipients.filter((recipient) => recipient.kind === "staff");

  return <>
    <section aria-labelledby="emails-invitations-summary-title" className="rounded-lg border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(43,45,42,0.04)]">
      <h2 id="emails-invitations-summary-title" className="text-base font-bold">Emails &amp; Invitations</h2>
      <dl className="mt-3 grid gap-2 text-xs">
        <Summary label="Couple Receipts" value={deliverySummary(coupleRecipients, true)} />
        <Summary label="Staff Notifications" value={deliverySummary(staffRecipients, false)} />
        <Summary label="Couple Invitations" value={invitationSummary(props.hasInvitedCouple, props.invitations, props.canInvite)} />
      </dl>
      <button type="button" onClick={() => setOpen(true)} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-border bg-white px-3 py-2 text-sm font-semibold text-text-primary transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
        <Mail className="size-4" aria-hidden="true" />Manage Emails &amp; Invitations
      </button>
    </section>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full max-w-none gap-0 overflow-hidden p-0 sm:max-w-[640px]">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 sm:px-6">
          <SheetTitle>Emails &amp; Invitations</SheetTitle>
          <SheetDescription className="break-words">{props.coupleName} · Manage receipt emails, staff notifications, and account invitations.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <Tabs value={tab} onValueChange={(value) => { if (value === "receipts" || value === "staff" || value === "invitations") setTab(value); }} className="min-w-0">
            <TabsListViewport className="w-full"><TabsList aria-label="Email and invitation management" className="w-full min-w-max justify-start"><TabsTrigger value="receipts" className="flex-1">Couple Receipts</TabsTrigger><TabsTrigger value="staff" className="flex-1">Staff Notifications</TabsTrigger><TabsTrigger value="invitations" className="flex-1">Invitations</TabsTrigger></TabsList></TabsListViewport>
            <TabsContent value="receipts"><IntakeEmailNotificationsSection requestId={props.requestId} recipients={props.recipients} group="couple" /></TabsContent>
            <TabsContent value="staff"><IntakeEmailNotificationsSection requestId={props.requestId} recipients={props.recipients} group="staff" /></TabsContent>
            <TabsContent value="invitations">{props.canInvite ? <CoupleAccountInvitationsSection requestId={props.requestId} status={props.status} hasInvitedCouple={props.hasInvitedCouple} people={props.people} invitations={props.invitations} /> : <p className="text-sm text-text-muted">Couple invitation details and actions are managed by Admin users.</p>}</TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  </>;
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-2">
    <dt className="font-medium text-text-muted">{label}</dt>
    <dd className="break-words text-right text-text-primary">{value}</dd>
  </div>;
}
