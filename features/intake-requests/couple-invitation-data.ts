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
type Client = { from(table: string): Query };
type IntakeGroup = { invited_group_id: string | null };
type Invitation = { id: string; email: string; status: string };

export async function getIntakeCoupleInvitationStatuses(
  requestId: string,
  people: IntakePerson[],
): Promise<IntakeCoupleInvitationStatus[] | null> {
  const client = (await createServerSupabaseClient()) as unknown as Client;
  const requestResult = await client.from("intake_requests").select("invited_group_id").eq("id", requestId).maybeSingle();
  if (requestResult.error || !requestResult.data) return null;

  const groupId = (requestResult.data as IntakeGroup).invited_group_id;
  if (!groupId) return [];

  const invitationResult = await client.from("invitations").select("id,email,status").eq("group_id", groupId).order("created_at", { ascending: true }) as unknown as Result<unknown>;
  if (invitationResult.error || !Array.isArray(invitationResult.data)) return null;

  const invitations = invitationResult.data as Invitation[];
  return people.map((person) => {
    const invitation = invitations.find((candidate) => candidate.email.trim().toLowerCase() === person.email.trim().toLowerCase());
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
