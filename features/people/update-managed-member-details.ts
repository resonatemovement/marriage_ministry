"use server";

import { revalidatePath } from "next/cache";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { isValidPhone, normalizePhone } from "@/features/onboarding/phone";

export async function updateManagedMemberDetails(form: FormData): Promise<{ success: true } | { error: string }> {
  const groupId = String(form.get("groupId") ?? "");
  const profileId = String(form.get("profileId") ?? "");
  const firstName = String(form.get("firstName") ?? "").trim();
  const lastName = String(form.get("lastName") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();
  const gender = String(form.get("gender") ?? "");
  const expected = ["expectedFirstName", "expectedLastName", "expectedPhone", "expectedGender", "expectedEmail"].map((field) => String(form.get(field) ?? ""));
  if (!groupId || !profileId || !firstName || firstName.length > 80 || !lastName || lastName.length > 80
    || (phone && !isValidPhone(phone)) || (gender && gender !== "male" && gender !== "female")) {
    return { error: "Enter a first and last name and a valid phone number." };
  }
  await requireOneOfWorkspaces(["admin", "campus_lead"], `/people/${groupId}`);
  const blocked = await viewAsWriteBlockMessage();
  if (blocked) return { error: blocked };
  const client = (await createServerSupabaseClient()) as unknown as { rpc(name: "update_managed_member_details", args: Record<string, string>): Promise<{ data: boolean | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("update_managed_member_details", {
    target_group_id: groupId, target_profile_id: profileId,
    expected_first_name: expected[0]!, expected_last_name: expected[1]!, expected_phone: expected[2]!, expected_gender: expected[3]!, expected_email: expected[4]!,
    next_first_name: firstName, next_last_name: lastName, next_phone: phone ? normalizePhone(phone) : "", next_gender: gender,
  });
  if (error || data !== true) return { error: error?.message.includes("changed since") ? "Member details changed since you opened this form. Refresh and try again." : "Member details could not be saved." };
  revalidatePath(`/people/${groupId}`);
  revalidatePath("/people");
  revalidatePath("/workspace");
  return { success: true };
}
