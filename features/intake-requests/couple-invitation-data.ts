import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";

import type { IntakePerson } from "./types";

export type IntakeCoupleInvitationStatus = {
  personId: string;
  invitationId: string | null;
  status: "pending" | "accepted" | "expired" | "revoked" | "unavailable";
};

type Result<T> = { data: T | null; error: { message: string } | null };
type Query = {
  select(columns: string): Query;
  eq(column: string, value: string): Query;
  order(column: string, options: { ascending: boolean }): Query;
  maybeSingle(): Promise<Result<unknown>>;
  then(onfulfilled: (value: Result<unknown>) => unknown): Promise<unknown>;
};
type Client = {
  from(table: "invitations"): Query;
  rpc(name: "get_campus_lead_intake_couple_invitation_statuses", args: { target_request_id: string }): Promise<Result<unknown>>;
};
type Invitation = { id: string; email: string; status: string };
type CampusLeadInvitation = { invitation_id: string; email: string; status: string };

export async function getIntakeCoupleInvitationStatuses(
  requestId: string,
  groupId: string,
  people: IntakePerson[],
  campusLeadOnly = false,
): Promise<IntakeCoupleInvitationStatus[] | null> {
  const client = (await createServerSupabaseClient()) as unknown as Client;
  if (!groupId) return [];

  let invitations: Invitation[];
  if (campusLeadOnly) {
    const result = await client.rpc("get_campus_lead_intake_couple_invitation_statuses", { target_request_id: requestId });
    if (result.error || !Array.isArray(result.data)) return null;
    invitations = (result.data as CampusLeadInvitation[]).map(({ invitation_id, email, status }) => ({ id: invitation_id, email, status }));
  } else {
    const result = await client.from("invitations").select("id,email,status").eq("group_id", groupId).order("created_at", { ascending: true }) as unknown as Result<unknown>;
    if (result.error || !Array.isArray(result.data)) return null;
    invitations = result.data as Invitation[];
  }
  return people.map((person) => {
    const invitation = invitations.filter((candidate) => candidate.email.trim().toLowerCase() === person.email.trim().toLowerCase()).at(-1);
    return {
      personId: person.id,
      invitationId: invitation?.id ?? null,
      status: invitation && isInvitationStatus(invitation.status) ? invitation.status : "unavailable",
    };
  });
}

function isInvitationStatus(value: string): value is IntakeCoupleInvitationStatus["status"] {
  return value === "pending" || value === "accepted" || value === "expired" || value === "revoked";
}
