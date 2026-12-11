import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { eligibleIntakeRecipients, type IntakeRecipientProfile } from "@/features/notifications/recipients";

export type IntakeEmailRecipientKind = "requester" | "partner" | "staff";
export type IntakeEmailAttempt = {
  id: string;
  attemptNumber: number;
  status: string;
  errorCategory: string | null;
  createdAt: string;
};
export type IntakeEmailRecipient = {
  key: string;
  kind: IntakeEmailRecipientKind;
  staffProfileId: string | null;
  label: string;
  email: string;
  eligible: boolean;
  attempts: IntakeEmailAttempt[];
};

type QueryResult = { data: unknown; error: unknown };
type Query = {
  select: (columns: string) => Query;
  eq: (column: string, value: string) => Query;
  in: (column: string, values: string[]) => Query;
  order: (column: string, options: { ascending: boolean }) => Query;
  maybeSingle: () => Promise<QueryResult>;
};
type AnyClient = { from: (table: string) => Query };
type IntakePersonRow = { person_position: "requester" | "partner"; first_name: string; last_name: string; email: string };
type DeliveryRow = { id: string; template_key: string; recipient_profile_id: string | null; recipient_email: string; status: string; error_category: string | null; created_at: string; attempt_number: number };
type StaffRow = { id: string; first_name: string | null; last_name: string | null; email: string | null; status: string; campus_lead_assignments: { campus_id: string; ended_at: string | null }[] | null };

const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

export async function getIntakeEmailNotificationRecipients(requestId: string): Promise<IntakeEmailRecipient[] | null> {
  const authenticated = await createServerSupabaseClient() as unknown as AnyClient;
  const access = await authenticated.from("intake_requests").select("id").eq("id", requestId).maybeSingle();
  if (access.error || !access.data) return null;

  const service = createServiceRoleSupabaseClient() as unknown as AnyClient;
  const [requestResult, deliveryResult] = await Promise.all([
    service.from("intake_requests").select("id,campus_id,people:intake_request_people(person_position,first_name,last_name,email)").eq("id", requestId).maybeSingle(),
    execute(service.from("notification_deliveries").select("id,template_key,recipient_profile_id,recipient_email,status,error_category,created_at,attempt_number").eq("related_entity_type", "intake_request").eq("related_entity_id", requestId).eq("event_type", "intake.submitted").order("created_at", { ascending: true })),
  ]);
  if (requestResult.error || deliveryResult.error || !requestResult.data) throw new Error("Unable to load Intake email delivery history.");

  const request = requestResult.data as { campus_id: string | null; people: IntakePersonRow[] | null };
  const people = request.people ?? [];
  const deliveries = (deliveryResult.data ?? []) as DeliveryRow[];
  const recipientRows = new Map<string, IntakeEmailRecipient>();
  for (const kind of ["requester", "partner"] as const) {
    const person = people.find((row) => row.person_position === kind);
    if (!person) continue;
    const email = person.email.trim().toLowerCase();
    const key = `${kind}:${email}`;
    recipientRows.set(key, {
      key,
      kind,
      staffProfileId: null,
      label: kind === "requester" ? "Requester" : "Partner",
      email: person.email,
      eligible: validEmail(email),
      attempts: deliveries.filter((row) => row.template_key === "intake_submitted_couple_email" && row.recipient_profile_id === null && row.recipient_email.toLowerCase() === email).map(toAttempt),
    });
  }
  const currentCoupleEmails = new Set(people.map((person) => person.email.trim().toLowerCase()));
  const previousCoupleEmailRows = deliveries.filter((row) => row.template_key === "intake_submitted_couple_email" && row.recipient_profile_id === null && !currentCoupleEmails.has(row.recipient_email.toLowerCase()));
  for (const email of new Set(previousCoupleEmailRows.map((row) => row.recipient_email.toLowerCase()))) {
    const key = `previous-couple:${email}`;
    recipientRows.set(key, {
      key,
      kind: "requester",
      staffProfileId: null,
      label: "Previous recipient",
      email,
      eligible: false,
      attempts: previousCoupleEmailRows.filter((row) => row.recipient_email.toLowerCase() === email).map(toAttempt),
    });
  }

  const [roleResult, staffResult] = await Promise.all([
    execute(service.from("profile_roles").select("profile_id,role").in("role", ["admin", "super_admin", "campus_lead"])),
    execute(service.from("profiles").select("id,first_name,last_name,email,status,campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at)").eq("status", "active")),
  ]);
  if (roleResult.error || staffResult.error) throw new Error("Unable to load eligible Intake notification recipients.");
  const roleRows = (roleResult.data ?? []) as { profile_id: string; role: string }[];
  const rolesByProfile = new Map<string, { role: string }[]>();
  for (const role of roleRows) rolesByProfile.set(role.profile_id, [...(rolesByProfile.get(role.profile_id) ?? []), { role: role.role }]);
  const staffData = (staffResult.data ?? []) as StaffRow[];
  const profiles = staffData.map((profile) => ({ ...profile, profile_roles: rolesByProfile.get(profile.id) ?? [] })) as IntakeRecipientProfile[];
  const eligibleStaff = eligibleIntakeRecipients(profiles, request.campus_id);
  const profileById = new Map(staffData.map((profile) => [profile.id, profile]));
  const staffIds = new Set([...eligibleStaff.map((staff) => staff.profileId), ...deliveries.filter((row) => row.template_key === "intake_submitted_admin_email" && row.recipient_profile_id).map((row) => row.recipient_profile_id!) ]);

  for (const profileId of staffIds) {
    const profile = profileById.get(profileId);
    const history = deliveries.filter((row) => row.template_key === "intake_submitted_admin_email" && row.recipient_profile_id === profileId);
    const email = eligibleStaff.find((staff) => staff.profileId === profileId)?.email ?? history.at(-1)?.recipient_email ?? profile?.email ?? "";
    if (!email) continue;
    const eligible = eligibleStaff.some((staff) => staff.profileId === profileId) && validEmail(email);
    const name = profile ? [profile.first_name, profile.last_name].filter(Boolean).join(" ") : "";
    const key = `staff:${profileId}`;
    recipientRows.set(key, {
      key,
      kind: "staff",
      staffProfileId: profileId,
      label: eligible ? name || "Staff" : name || "Previous staff recipient",
      email,
      eligible,
      attempts: history.map(toAttempt),
    });
  }

  const unlinkedStaffEmailRows = deliveries.filter((row) => row.template_key === "intake_submitted_admin_email" && row.recipient_profile_id === null);
  for (const email of new Set(unlinkedStaffEmailRows.map((row) => row.recipient_email.toLowerCase()))) {
    const key = `previous-staff:${email}`;
    recipientRows.set(key, {
      key,
      kind: "staff",
      staffProfileId: null,
      label: "Previous staff recipient",
      email,
      eligible: false,
      attempts: unlinkedStaffEmailRows.filter((row) => row.recipient_email.toLowerCase() === email).map(toAttempt),
    });
  }

  return [...recipientRows.values()].sort((left, right) => {
    const order = { requester: 0, partner: 1, staff: 2 };
    return order[left.kind] - order[right.kind] || left.label.localeCompare(right.label);
  });
}

function toAttempt(row: DeliveryRow): IntakeEmailAttempt {
  return { id: row.id, attemptNumber: row.attempt_number, status: row.status, errorCategory: row.error_category, createdAt: row.created_at };
}

function execute(query: Query): Promise<QueryResult> {
  return query as unknown as Promise<QueryResult>;
}
