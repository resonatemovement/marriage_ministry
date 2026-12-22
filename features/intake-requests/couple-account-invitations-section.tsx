"use client";

import { ResendInvitationButton } from "@/features/people/resend-invitation-button";
import type { IntakePerson } from "./types";
import type { IntakeCoupleInvitationStatus } from "./couple-invitation-data";

type Partner = Pick<IntakePerson, "id" | "firstName" | "lastName">;
type Props = {
  hasInvitedCouple: boolean;
  people: Partner[];
  invitations: IntakeCoupleInvitationStatus[] | null;
};

export function CoupleAccountInvitationsSection({ hasInvitedCouple, people, invitations }: Props) {
  return <div>
    {!hasInvitedCouple ? <div>
      <p className="text-sm text-text-muted">No Couple account invitations have been created. Initial invitations are available in Manage Request.</p>
    </div> : invitations === null ? <p className="text-sm text-text-muted">Invitation status is unavailable. Refresh the page or manage invitations from People.</p> : <ul className="divide-y divide-border">{people.map((person) => {
      const invitation = invitations.find((item) => item.personId === person.id);
      const name = [person.firstName, person.lastName].filter(Boolean).join(" ") || "Partner";
      return <li key={person.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
        <div className="min-w-0"><p className="break-words text-sm font-medium">{name}</p><p className="mt-0.5 text-xs font-semibold text-text-primary">{invitation?.status === "unavailable" || !invitation ? "Unavailable" : invitation.status[0]!.toUpperCase() + invitation.status.slice(1)}</p></div>
        {invitation?.status === "pending" && invitation.invitationId ? <ResendInvitationButton invitationId={invitation.invitationId} label="Resend Invitation" className="shrink-0" /> : null}
      </li>;
    })}</ul>}
  </div>;
}
