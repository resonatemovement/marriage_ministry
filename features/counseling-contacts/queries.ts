import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { createDetailMember, type PeopleDetailMember } from "@/features/people/detail-model";
import { orderCouplePartners } from "@/features/people/partner-order";
import { coupleDisplayName, operationalTeamDisplayName } from "@/features/people/types";
import { getOperationalTeamDisplayNames } from "@/features/people/team-display-name-queries";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { requireImpersonatedCoupleCase } from "@/features/couple-workspace/read-context";
import { getImpersonatedCampusLeadCaseAccess, getImpersonatedCoachCaseScope, getImpersonatedCounselorCaseScope } from "@/features/counseling-sessions/view-as-scope";

export type CounselingContactDetail = {
  id: string;
  name: string;
  kind: "couple" | "team";
  roleLabel: string;
  campus: string | null;
  caseStatus: string | null;
  members: PeopleDetailMember[];
};

type ContactRow = {
  group_id: string; group_name: string | null; group_type: string; assignment_type: string | null;
  campus_name: string | null; member_id: string; first_name: string | null; last_name: string | null;
  email: string | null; phone: string | null; photo_path: string | null; profile_status: string;
  onboarding_completed_at: string | null; roles: string[]; gender?: "male" | "female" | null; case_status?: string;
};

function roleLabel(assignmentType: string | null, groupType: string) {
  if (assignmentType === "couple" || groupType === "couple") return "Couple";
  if (assignmentType === "campus_lead" || groupType === "campus_lead_team") return "Campus Lead";
  if (assignmentType === "coach" || groupType === "coach_team") return "Coach";
  return "Counselor";
}

export async function getCounselingContactDetail(caseId: string, groupId: string): Promise<CounselingContactDetail | null> {
  const supabase = await createServerSupabaseClient();
  const request = await getRequestIdentity();
  const rpcName = request?.isImpersonating ? "get_view_as_counseling_contact_group" : "get_counseling_contact_group";
  if (request?.isImpersonating) {
    if (request.effectiveIdentity.roles.includes("campus_lead")) {
      const access = await getImpersonatedCampusLeadCaseAccess(caseId);
      if (access?.kind !== "direct") return null;
      const { data: counselingCase, error: caseError } = await supabase.from("counseling_cases")
        .select("couple_group_id").eq("id", caseId).maybeSingle();
      if (caseError || counselingCase?.couple_group_id !== groupId) return null;
    } else if (request.effectiveIdentity.roles.includes("counselor")) {
      const scope = await getImpersonatedCounselorCaseScope();
      if (!scope?.caseIds.includes(caseId)) return null;
      const { data: counselingCase, error: caseError } = await supabase.from("counseling_cases")
        .select("couple_group_id").eq("id", caseId).maybeSingle();
      if (caseError || counselingCase?.couple_group_id !== groupId) return null;
    } else if (request.effectiveIdentity.roles.includes("coach")) {
      const scope = await getImpersonatedCoachCaseScope();
      if (!scope?.caseIds.includes(caseId)) return null;
      const { data: counselingCase, error: caseError } = await supabase.from("counseling_cases")
        .select("couple_group_id").eq("id", caseId).maybeSingle();
      if (caseError || counselingCase?.couple_group_id !== groupId) return null;
    } else {
      const context = await requireImpersonatedCoupleCase(caseId);
      if (!context) return null;
      const { data: assignment, error: assignmentError } = await context.client.from("case_assignments")
        .select("assigned_group_id").eq("counseling_case_id", caseId).eq("assignment_type", "counselor")
        .eq("assigned_group_id", groupId).is("ended_at", null).limit(1).maybeSingle();
      if (assignmentError || !assignment) return null;
    }
  }
  const contactClient = supabase as unknown as {
    rpc(
      name: "get_counseling_contact_group" | "get_view_as_counseling_contact_group",
      args: { target_case_id: string; target_group_id: string },
    ): Promise<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await contactClient.rpc(
    rpcName,
    { target_case_id: caseId, target_group_id: groupId },
  );
  if (error) throw new Error("Counseling contact data is unavailable");
  const rows = (data ?? []) as unknown as ContactRow[];
  const first = rows[0];
  if (!first) return null;
  if (rows.some((row) => !Object.prototype.hasOwnProperty.call(row, "onboarding_completed_at"))) {
    throw new Error("Counseling contact onboarding status is unavailable");
  }
  const members = await Promise.all(rows.map(async (row) => createDetailMember({
    id: row.member_id,
    firstName: row.first_name,
    gender: row.gender ?? null,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    photoPath: row.photo_path,
    photoUrl: await getProfilePhotoUrl(row.photo_path),
    roles: row.roles ?? [],
    status: row.profile_status === "invited" || row.profile_status === "password_required" || row.profile_status === "onboarding" || row.profile_status === "deactivated" ? row.profile_status : "active",
    onboardingCompletedAt: row.onboarding_completed_at,
  })));
  const kind = first.group_type === "couple" ? "couple" : "team";
  const orderedMembers = kind === "couple" ? orderCouplePartners(members) : members;
  const currentTeamNames = kind === "team" ? await getOperationalTeamDisplayNames(supabase, [first.group_id]) : null;
  const memberDerivedName = operationalTeamDisplayName({
    group_type: first.group_type,
    group_members: rows.map((row) => ({ ended_at: null, profile: { first_name: row.first_name, last_name: row.last_name, email: row.email } })),
  });
  const rowsByMemberId = new Map(rows.map((row) => [row.member_id, row]));
  const name = kind === "couple"
    ? coupleDisplayName(first.group_name, orderedMembers.map(({ firstName, lastName, email, gender }) => ({ firstName, lastName, email, gender })), [])
    : currentTeamNames?.get(first.group_id) ?? memberDerivedName ?? first.group_name ?? "Counseling contact";
  return {
    id: first.group_id,
    name: kind === "couple" && name === "Pending Couple invitation" ? "Couple" : name,
    kind,
    roleLabel: roleLabel(first.assignment_type, first.group_type),
    campus: first.campus_name,
    caseStatus: first.case_status ?? null,
    members: orderedMembers.map((member) => {
      const row = rowsByMemberId.get(member.id);
      if (row?.onboarding_completed_at) {
        return { ...member, onboardingStatus: "Onboarding Complete", onboardingComplete: true };
      }
      return member;
    }),
  };
}

export async function getCurrentCoupleCounselor(caseId?: string, suppliedClient?: SupabaseClient<Database>) {
  let supabase: SupabaseClient<Database>;
  let resolvedCaseId: string;
  let assignedGroupId: string;
  if (!caseId || !suppliedClient) {
    supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("get_current_couple_case_counselor");
    if (error) throw new Error("Couple Workspace is unavailable");
    const counselor = data?.[0];
    if (!counselor) return null;
    resolvedCaseId = counselor.counseling_case_id;
    assignedGroupId = counselor.counselor_group_id;
  } else {
    supabase = suppliedClient;
    const { data, error } = await supabase.from("case_assignments")
      .select("assigned_group_id")
      .eq("counseling_case_id", caseId).eq("assignment_type", "counselor").is("ended_at", null)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error("Couple Workspace is unavailable");
    if (!data?.assigned_group_id) return null;
    resolvedCaseId = caseId;
    assignedGroupId = data.assigned_group_id;
  }

  const { data, error } = await supabase.rpc("get_counseling_contact_group", {
    target_case_id: resolvedCaseId,
    target_group_id: assignedGroupId,
  });
  if (error) throw new Error("Couple Workspace is unavailable");
  const memberRows = (data ?? []) as unknown as Array<{
    group_id: string;
    group_name: string | null;
    group_type: string;
    member_id: string;
    member_position?: number | null;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  }>;
  const first = memberRows[0];
  if (!first) return null;
  const name = first ? operationalTeamDisplayName({
    group_type: first.group_type,
    name: first.group_name,
    group_members: memberRows.map((member) => ({
      ended_at: null,
      member_position: member.member_position ?? null,
      profile: { id: member.member_id, first_name: member.first_name, last_name: member.last_name, email: member.email },
    })),
  }, { includePendingMember: false }) : null;
  return { caseId: resolvedCaseId, id: assignedGroupId, name: name ?? first?.group_name ?? "Pending Counselor Invitation" };
}
