import "server-only";

import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";

import { recordDeliveryFailure, sendDeliveryAttempt } from "./delivery";
import { createResendEmailProvider } from "./provider";
import { eligibleIntakeRecipients, type IntakeRecipientProfile } from "./recipients";
import { notificationTemplateDefaults, renderAdminIntakeSubmittedEmail, renderCoupleIntakeSubmittedEmail } from "./templates";
import type { DeliveryStore } from "./types";
import { orderCouplePartners } from "@/features/people/partner-order";

type IntakeRow = {
  id: string;
  campus_id: string | null;
  relationship_status: string;
  requested_support: string[];
  submitted_at: string;
  campus: { name: string } | null;
  campus_other: string | null;
  people: { person_position: "requester" | "partner"; first_name: string; last_name: string; email: string; gender?: "male" | "female" | null }[] | null;
};
type RoleRow = { profile_id: string; role: string };

function createDeliveryStore(client: ReturnType<typeof createServiceRoleSupabaseClient>): DeliveryStore {
  const persistenceError = (code: unknown) => {
    const error = new Error("Notification delivery persistence failed.");
    if (typeof code === "string" && /^[A-Z0-9_-]{1,32}$/i.test(code)) Object.assign(error, { code });
    return error;
  };
  return {
    async create(input) {
      const { data, error } = await client.from("notification_deliveries" as never).insert({
        event_type: input.eventType,
        related_entity_type: input.relatedEntityType,
        related_entity_id: input.relatedEntityId,
        template_key: input.templateKey,
        channel: input.channel,
        recipient_profile_id: input.recipientProfileId,
        recipient_email: input.recipientEmail,
      } as never).select("id").single();
      if (error || !data) throw persistenceError(error?.code);
      return (data as unknown as { id: string }).id;
    },
    async markSent(id, providerMessageId) {
      const { error } = await client.from("notification_deliveries" as never).update({ status: "sent", provider_message_id: providerMessageId, sent_at: new Date().toISOString() } as never).eq("id", id).eq("status", "pending");
      if (error) throw persistenceError(error.code);
    },
    async markFailed(id, errorCategory, errorMessage) {
      const { error } = await client.from("notification_deliveries" as never).update({ status: "failed", error_category: errorCategory, error_message: errorMessage.slice(0, 500), failed_at: new Date().toISOString() } as never).eq("id", id).eq("status", "pending");
      if (error) throw persistenceError(error.code);
    },
  };
}

const relationshipLabels: Record<string, string> = { pre_engaged: "Pre-engaged", engaged: "Engaged", married: "Married" };
const supportLabels: Record<string, string> = { lay_counselor: "Lay counselor", professional_referral: "Professional referral" };

function safeErrorCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = error.code;
  return typeof code === "string" && /^[A-Z0-9_-]{1,32}$/i.test(code) ? code : undefined;
}

function stageError(code: unknown) {
  const error = new Error("Intake notification prerequisite failed.");
  if (typeof code === "string" && /^[A-Z0-9_-]{1,32}$/i.test(code)) Object.assign(error, { code });
  return error;
}

async function safeDelivery(attemptName: string, attempt: () => Promise<unknown>) {
  try {
    const result = await attempt();
    if (typeof result === "object" && result !== null && "success" in result && result.success === false) {
      const errorCategory = "errorCategory" in result ? result.errorCategory : "provider_unavailable";
      console.error(errorCategory === "routing_blocked" ? "Intake notification delivery was blocked by routing policy." : "Intake notification provider rejected a delivery.", {
        attempt: attemptName,
        errorCategory,
      });
    }
  } catch (error) {
    console.error("Intake notification attempt failed.", {
      attempt: attemptName,
      errorCode: safeErrorCode(error),
    });
  }
}

export async function dispatchIntakeSubmittedNotifications(intakeRequestId: string) {
  let failureStage = "create_service_client";
  try {
    const client = createServiceRoleSupabaseClient();
    failureStage = "load_intake_and_staff_roles";
    const [{ data: intakeData, error: intakeError }, { data: roleData, error: roleError }] = await Promise.all([
      client.from("intake_requests" as never).select("id,campus_id,relationship_status,requested_support,submitted_at,campus_other,campus:campuses(name),people:intake_request_people(person_position,first_name,last_name,email,gender)").eq("id", intakeRequestId).maybeSingle(),
      client.from("profile_roles").select("profile_id,role").in("role", ["admin", "super_admin", "campus_lead"]),
    ]);
    if (intakeError || roleError || !intakeData) throw stageError(intakeError?.code ?? roleError?.code);
    const roles = (roleData ?? []) as RoleRow[];
    const profileIds = [...new Set(roles.map((role) => role.profile_id))];
    failureStage = "load_staff_profiles";
    const { data: profileData, error: profileError } = profileIds.length
      ? await client.from("profiles" as never).select("id,email,status,campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at)").in("id", profileIds).eq("status", "active")
      : { data: [], error: null };
    if (profileError) throw stageError(profileError.code);
    const rolesByProfile = new Map<string, { role: string }[]>();
    for (const role of roles) rolesByProfile.set(role.profile_id, [...(rolesByProfile.get(role.profile_id) ?? []), { role: role.role }]);
    const eligibleProfiles = ((profileData ?? []) as unknown as Array<{ id: string; email: string | null; status: string; campus_lead_assignments: { campus_id: string; ended_at: string | null }[] | null }>).map((profile) => ({ ...profile, profile_roles: rolesByProfile.get(profile.id) ?? [] })) as IntakeRecipientProfile[];

    const intake = intakeData as unknown as IntakeRow;
    failureStage = "prepare_notifications";
    const people = intake.people ?? [];
    const requester = people.find((person) => person.person_position === "requester");
    const partner = people.find((person) => person.person_position === "partner");
    if (!requester || !partner) throw new Error("Submitted Intake Request people are unavailable.");

    const store = createDeliveryStore(client);
    const provider = createResendEmailProvider();
    const coupleName = orderCouplePartners([requester, partner]).map((person) => `${person.first_name} ${person.last_name}`).join(" & ");
    const submittedDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(intake.submitted_at));
    const requestedSupport = intake.requested_support.map((support) => supportLabels[support] ?? support).join(", ");
    const attempts: Array<Promise<void>> = [
      safeDelivery("partner_receipt_requester", () => sendDeliveryAttempt({ eventType: "intake.submitted", relatedEntityType: "intake_request", relatedEntityId: intake.id, templateKey: "intake_submitted_couple_email", channel: notificationTemplateDefaults.intake_submitted_couple_email.channel, recipientProfileId: null, recipientEmail: requester.email, message: renderCoupleIntakeSubmittedEmail({ firstName: requester.first_name }, requester.email) }, store, provider)),
      safeDelivery("partner_receipt_partner", () => sendDeliveryAttempt({ eventType: "intake.submitted", relatedEntityType: "intake_request", relatedEntityId: intake.id, templateKey: "intake_submitted_couple_email", channel: notificationTemplateDefaults.intake_submitted_couple_email.channel, recipientProfileId: null, recipientEmail: partner.email, message: renderCoupleIntakeSubmittedEmail({ firstName: partner.first_name }, partner.email) }, store, provider)),
    ];
    const appUrl = process.env.APP_URL;
    if (appUrl) {
      const reviewUrl = new URL(`/intake-requests/${intake.id}`, appUrl).toString();
      for (const admin of eligibleIntakeRecipients(eligibleProfiles, intake.campus_id)) {
        attempts.push(safeDelivery("staff_notification", () => sendDeliveryAttempt({ eventType: "intake.submitted", relatedEntityType: "intake_request", relatedEntityId: intake.id, templateKey: "intake_submitted_admin_email", channel: notificationTemplateDefaults.intake_submitted_admin_email.channel, recipientProfileId: admin.profileId, recipientEmail: admin.email, message: renderAdminIntakeSubmittedEmail({ coupleName, relationshipStatus: relationshipLabels[intake.relationship_status] ?? intake.relationship_status, campusName: intake.campus?.name ?? intake.campus_other ?? "Not provided", submittedDate, requestedSupport, reviewUrl }, admin.email) }, store, provider)));
      }
    } else {
      for (const admin of eligibleIntakeRecipients(eligibleProfiles, intake.campus_id)) {
        attempts.push(safeDelivery("staff_configuration_failure_record", () => recordDeliveryFailure({ eventType: "intake.submitted", relatedEntityType: "intake_request", relatedEntityId: intake.id, templateKey: "intake_submitted_admin_email", channel: notificationTemplateDefaults.intake_submitted_admin_email.channel, recipientProfileId: admin.profileId, recipientEmail: admin.email }, store, "configuration", "Admin intake notification requires APP_URL.")));
      }
    }
    await Promise.all(attempts);
  } catch (error) {
    console.error("Intake notification dispatch failed after intake submission.", {
      stage: failureStage,
      errorCode: safeErrorCode(error),
    });
  }
}
