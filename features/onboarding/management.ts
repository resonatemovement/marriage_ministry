"use server";

import { revalidatePath } from "next/cache";

import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { normalizePhone } from "./phone";
import { isValidPhone } from "./phone";
import { isProfilePhotoUpload, restoreProfilePhoto, storeProfilePhoto } from "./profile-photo-server";
import { broadcastProfilePhotoInvalidation } from "@/features/people/profile-photo-invalidation";
import { processRequestedOnboardingReminder } from "@/features/notifications/onboarding-reminders";

type Result = { success: true } | { error: string };
type ManagementClient = { rpc(name: "admin_assert_incomplete_profile" | "admin_update_incomplete_profile" | "admin_complete_onboarding" | "admin_set_profile_photo", args: Record<string, unknown>): Promise<{ error: { message: string } | null }> };

function value(formData: FormData, name: string) { const raw = formData.get(name); return typeof raw === "string" ? raw.trim() : ""; }

export async function recoverIncompleteProfile(formData: FormData): Promise<Result> {
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  const profileId = value(formData, "profileId");
  const firstName = value(formData, "firstName");
  const lastName = value(formData, "lastName");
  const phone = value(formData, "phone");
  const campusId = value(formData, "campusId");
  if (!profileId || !firstName || !lastName || !phone || !campusId || !isValidPhone(phone)) return { error: "Complete all required fields with a valid phone and campus." };
  await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${profileId}`);
  const client = (await createServerSupabaseClient()) as unknown as ManagementClient;
  const file = formData.get("photo");
  if (file !== null && !isProfilePhotoUpload(file)) return { error: "Choose a valid profile photo before saving." };
  let uploaded: Awaited<ReturnType<typeof storeProfilePhoto>> | null = null;
  if (file !== null) {
    const eligibility = await client.rpc("admin_assert_incomplete_profile", { target_profile_id: profileId });
    if (eligibility.error) return { error: eligibility.error.message };
    uploaded = await storeProfilePhoto(profileId, file as File);
    if (!uploaded.success) return { error: uploaded.error };
  }
  const { error } = await client.rpc("admin_update_incomplete_profile", { target_profile_id: profileId, target_first_name: firstName, target_last_name: lastName, target_phone: normalizePhone(phone), target_campus_id: campusId });
  if (error) { if (uploaded) await restoreProfilePhoto(uploaded.path, uploaded.previousPhoto); return { error: error.message }; }
  if (uploaded) {
    const { error: photoError } = await client.rpc("admin_set_profile_photo", { target_profile_id: profileId });
    if (photoError) { await restoreProfilePhoto(uploaded.path, uploaded.previousPhoto); return { error: photoError.message }; }
    await broadcastProfilePhotoInvalidation(profileId);
  }
  revalidatePath(`/people/${profileId}`); revalidatePath("/people");
  return { success: true };
}

export async function updateOwnProfile(formData: FormData): Promise<Result> {
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  const firstName = value(formData, "firstName"); const lastName = value(formData, "lastName"); const phone = value(formData, "phone");
  if (!firstName || !lastName || !phone || !isValidPhone(phone)) return { error: "Enter a first name, last name, and valid phone number." };
  const client = (await createServerSupabaseClient()) as unknown as ManagementClient & { rpc(name: "update_own_profile", args: Record<string, unknown>): Promise<{ error: { message: string } | null }> };
  const { error } = await client.rpc("update_own_profile", { target_first_name: firstName, target_last_name: lastName, target_phone: normalizePhone(phone) });
  if (error) return { error: error.message };
  revalidatePath("/profile"); revalidatePath("/workspace");
  return { success: true };
}

export async function completeIncompleteProfile(profileId: string): Promise<Result> {
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  if (!profileId) return { error: "Profile is required." };
  await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${profileId}`);
  const client = (await createServerSupabaseClient()) as unknown as ManagementClient;
  const { error } = await client.rpc("admin_complete_onboarding", { target_profile_id: profileId });
  if (error) return { error: error.message };
  revalidatePath(`/people/${profileId}`); revalidatePath("/people");
  return { success: true };
}

export async function requestManualOnboardingReminder(profileId: string): Promise<{ outcome: "sent" | "pending" | "failed" } | { error: string }> {
  const writeBlock = await viewAsWriteBlockMessage();
  if (writeBlock) return { error: writeBlock };
  if (!profileId) return { error: "Profile is required." };
  await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${profileId}`);
  const client = (await createServerSupabaseClient()) as unknown as {
    rpc(name: "request_manual_onboarding_reminder", args: { target_profile_id: string }): Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc("request_manual_onboarding_reminder", { target_profile_id: profileId });
  if (error) return { error: error.message };
  if (typeof data !== "string") return { error: "Reminder request was not recorded." };
  try {
    const result = await processRequestedOnboardingReminder(data);
    revalidatePath(`/people/${profileId}`);
    revalidatePath("/people");
    if (result.sent === 1) return { outcome: "sent" };
    if (result.failed === 1) return { outcome: "failed" };
    return { outcome: "pending" };
  } catch {
    return { outcome: "pending" };
  }
}

export async function getManualOnboardingReminderStatus(profileId: string) {
  if (!profileId) return { error: "Profile is required." } as const;
  await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${profileId}`);
  const client = (await createServerSupabaseClient()) as unknown as { rpc(name: "get_manual_onboarding_reminder_status", args: { target_profile_id: string }): Promise<{ data: { state: string; lastSentAt: string | null; requestedAt: string } | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("get_manual_onboarding_reminder_status", { target_profile_id: profileId });
  return error ? { error: error.message } as const : { status: data } as const;
}
