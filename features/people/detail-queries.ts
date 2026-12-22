import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";

import {
  groupOperationalStatuses,
  createPendingDetailMember,
  groupRecordType,
  createDetailMember,
  standaloneProfileRecordType,
  type GroupPeopleDetail,
  type PeopleDetail,
  type PeopleDetailMember,
  type ProfilePeopleDetail,
} from "./detail-model";
import { coupleDisplayName, intakeCoupleDisplayName, operationalTeamDisplayName } from "./types";
import { assignedCoupleAssignmentType } from "./team-assignment";
import { orderCouplePartners } from "./partner-order";
import { orderStaffMembers } from "./team-member-order";
import { peopleDetailGroupSelection } from "./selections";
import { intakeGenderForInvitation } from "./intake-gender";
import type { CoupleOversightProgress } from "./oversight-summary";
import { getCurrentCampusLeadOversight, getCurrentCampusLeadTeamDirectory, type CampusOversightRow } from "@/features/campus-lead/oversight-queries";
import { coupleCampusLabel, getAuthorizedCoupleCampuses } from "./couple-campuses";
import { getOperationalTeamDisplayNames } from "./team-display-name-queries";

type Row = Record<string, unknown>;

/** Uses the campus-scoped read RPC when ordinary group RLS hides a Couple. */
export async function getCampusLeadCoupleDetail(recordId: string): Promise<{ detail: GroupPeopleDetail; progress: CoupleOversightProgress } | null> {
  const client = await createServerSupabaseClient();
  const { data, error } = await (client as unknown as { rpc(name: string, args: { target_couple_group_id: string }): Promise<{ data: Row[] | null; error: { message: string } | null }> }).rpc("get_campus_lead_couple_detail", { target_couple_group_id: recordId });
  if (error) throw new Error(`Campus Lead Couple detail unavailable: ${error.message}`);
  const row = data?.[0];
  if (!row) return null;
  const affiliatedCampuses = (await getAuthorizedCoupleCampuses([recordId])).get(recordId) ?? [];
  const intakeResult = await client.from("intake_requests").select("id,status,submitted_at,campus_id,intake_request_people(first_name,last_name,person_position)").eq("invited_group_id", recordId).maybeSingle();
  if (intakeResult.error) throw new Error(`Campus Lead Couple origin unavailable: ${intakeResult.error.message}`);
  const intake = intakeResult.data?.campus_id === value(row, "campus_id") ? intakeResult.data : null;
  const partnerRows = rows(row.partners);
  const partnerMembers = await Promise.all(partnerRows.map(async (partner) => createDetailMember({
    id: value(partner, "id")!, firstName: value(partner, "first_name"), lastName: value(partner, "last_name"),
    gender: value(partner, "gender") as "male" | "female" | null, email: value(partner, "email"),
    phone: value(partner, "phone"), photoPath: value(partner, "photo_path"),
    photoUrl: await getProfilePhotoUrl(value(partner, "photo_path")), campusId: value(partner, "campus_id"),
    status: value(partner, "account_status") as "active" | "invited" | "password_required" | "onboarding" | "deactivated",
    onboardingCompletedAt: value(partner, "onboarding_completed_at"), roles: ["couple"],
  })));
  const { data: pendingInvitations, error: pendingError } = await (client as unknown as { rpc(name: "get_campus_lead_couple_pending_invitations_v2", args: { target_group_id: string }): Promise<{ data: (CampusLeadPendingInvitation & { campus_id: string; resend_eligible: boolean; gender: "male" | "female" | null; phone: string | null; member_position: number | null })[] | null; error: { message: string } | null }> }).rpc("get_campus_lead_couple_pending_invitations_v2", { target_group_id: recordId });
  if (pendingError) throw new Error("Campus Lead Couple invitations are unavailable");
  const pendingMembers = (pendingInvitations ?? []).map((invitation) => createPendingDetailMember({
    id: invitation.invitation_id, firstName: invitation.first_name, lastName: invitation.last_name, email: invitation.email, phone: invitation.phone, member_position: invitation.member_position,
    gender: invitation.gender ?? null,
    delivered: Boolean(invitation.last_delivery_succeeded_at), failed: Boolean(invitation.delivery_error_category), resendEligible: invitation.resend_eligible,
  }));
  const members = orderCouplePartners([...partnerMembers, ...pendingMembers]);
  const counselor = row.counselor as Row | null;
  const counselorTeamId = value(counselor, "team_id");
  const counselorTeamNames = counselorTeamId ? await getOperationalTeamDisplayNames(client, [counselorTeamId]) : null;
  const counselorName = counselorTeamId ? counselorTeamNames?.get(counselorTeamId) ?? value(counselor, "team_name") : value(counselor, "team_name");
  const detail: GroupPeopleDetail = {
    kind: "group", id: recordId, type: "couples", name: value(row, "couple_name")!,
    campusId: value(row, "campus_id"), campusIds: affiliatedCampuses.map((campus) => campus.campusId), campus: coupleCampusLabel(affiliatedCampuses) || value(row, "campus_name"), updatedAt: value(row, "group_updated_at")!,
    members, counselingStatus: value(row, "case_status") as GroupPeopleDetail["counselingStatus"],
    activeAssignmentCount: counselor ? 1 : 0, assignmentSummary: counselorName ?? "No active assignments",
    coachAssignment: null, counselorAssignment: counselorName, counselorTeamId: value(counselor, "team_id"), campusLeadAssignment: null,
    supervisionSummary: "Not applicable", operationalStatuses: groupOperationalStatuses({ type: "couples", members, activeAssignmentCount: counselor ? 1 : 0, hasCounselorAssignment: Boolean(counselor), supervisionCount: 0 }), assignedCouples: [],
    intakeOrigin: intake ? { id: intake.id, name: intake.intake_request_people.map((person) => [person.first_name, person.last_name].filter(Boolean).join(" ")).filter(Boolean).join(" & ") || null, status: intake.status, submittedAt: intake.submitted_at } : null,
  };
  return { detail, progress: {
    session: value(row, "session_progress"), currentSessionId: value(row, "current_session_id"), caseStatus: value(row, "case_status"),
    homework: row.homework_completion as CoupleOversightProgress["homework"],
    assessments: row.assessment_completion as CoupleOversightProgress["assessments"],
  } };
}

/** Replaces RLS-filtered team members with the same-campus authorized directory projection. */
type CampusLeadPendingInvitation = { invitation_id: string; first_name: string | null; last_name: string | null; email: string; status: "pending"; last_delivery_succeeded_at: string | null; delivery_error_category: string | null };

export async function getCampusLeadPendingGroupInvitations(groupId: string): Promise<CampusLeadPendingInvitation[]> {
  const client = await createServerSupabaseClient();
  const { data, error } = await (client as unknown as { rpc(name: "get_campus_lead_pending_group_invitations", args: { target_group_id: string }): Promise<{ data: CampusLeadPendingInvitation[] | null; error: { message: string } | null }> }).rpc("get_campus_lead_pending_group_invitations", { target_group_id: groupId });
  if (error) throw new Error("Campus Lead pending invitations are unavailable");
  return data ?? [];
}

export function mergeCampusLeadTeamDirectoryDetail(recordId: string, detail: GroupPeopleDetail, teams: Awaited<ReturnType<typeof getCurrentCampusLeadTeamDirectory>>["teams"], pendingInvitations?: CampusLeadPendingInvitation[]): GroupPeopleDetail | null {
  if (detail.type !== "coaches" && detail.type !== "counselors") return null;
  const team = teams.find((candidate) => candidate.team_id === recordId && candidate.campus_id === detail.campusId);
  if (!team) return null;
  const activeMembers = team.active_members.map((member) => createDetailMember({
    id: member.profile_id,
    firstName: member.first_name,
    lastName: member.last_name,
    email: member.email,
    phone: member.phone,
    photoPath: member.photo_path,
    photoUrl: member.photo_url ?? null,
    campusId: team.campus_id,
    status: member.account_status as "active" | "invited" | "password_required" | "onboarding" | "deactivated",
    onboardingCompletedAt: member.onboarding_completed_at,
    roles: [detail.type === "coaches" ? "coach" : "counselor"],
    member_position: member.member_position,
  }));
  const metadataById = new Map((pendingInvitations ?? []).map((invitation) => [invitation.invitation_id, invitation]));
  const pendingMembers = team.pending_invitations.map((invitation) => createPendingDetailMember({
    id: invitation.invitation_id,
    firstName: invitation.first_name,
    lastName: invitation.last_name,
    email: invitation.email,
    phone: invitation.phone,
    member_position: invitation.member_position,
    delivered: Boolean(metadataById.get(invitation.invitation_id)?.last_delivery_succeeded_at),
    failed: Boolean(metadataById.get(invitation.invitation_id)?.delivery_error_category),
    deliveryKnown: metadataById.has(invitation.invitation_id),
    resendEligible: metadataById.has(invitation.invitation_id),
  }));
  const members = orderStaffMembers([...activeMembers, ...pendingMembers]);
  const name = operationalTeamDisplayName({
    group_type: team.team_type,
    name: team.team_name,
    group_members: team.active_members.map((member) => ({ ended_at: null, member_position: member.member_position, profile: { id: member.profile_id, first_name: member.first_name, last_name: member.last_name, email: member.email } })),
    invitations: team.pending_invitations,
  }) ?? team.team_name;
  return {
    ...detail,
    name,
    members,
    operationalStatuses: groupOperationalStatuses({ type: detail.type, members, activeAssignmentCount: detail.activeAssignmentCount, hasCounselorAssignment: Boolean(detail.counselorAssignment), supervisionCount: detail.type === "coaches" && detail.supervisionSummary !== "No Counselors Assigned" ? 1 : 0 }),
  };
}

export async function getCampusLeadTeamDetail(recordId: string, detail: GroupPeopleDetail): Promise<GroupPeopleDetail | null> {
  if (detail.type !== "coaches" && detail.type !== "counselors") return null;
  const [{ teams, rows: oversightRows }, pendingInvitations] = await Promise.all([getCurrentCampusLeadOversight(), getCampusLeadPendingGroupInvitations(recordId)]);
  const merged = mergeCampusLeadTeamDirectoryDetail(recordId, detail, teams, pendingInvitations);
  if (!merged) return null;
  const assignedCouples = campusLeadDirectAssignedCouples(oversightRows, recordId, detail.type);
  const activeAssignmentCount = assignedCouples.length;
  return {
    ...merged,
    assignedCouples,
    activeAssignmentCount,
    assignmentSummary: activeAssignmentCount ? assignedCouples.map(({ name }) => name).join(", ") : "No active assignments",
    operationalStatuses: groupOperationalStatuses({ type: merged.type, members: merged.members, activeAssignmentCount, hasCounselorAssignment: Boolean(merged.counselorAssignment), supervisionCount: merged.type === "coaches" && merged.supervisionSummary !== "No Counselors Assigned" ? 1 : 0 }),
  };
}

/** Match the same authorized Couple projection used by the Campus Lead directory and progress views. */
function campusLeadDirectAssignedCouples(rows: CampusOversightRow[], teamId: string, teamType: GroupPeopleDetail["type"]): GroupPeopleDetail["assignedCouples"] {
  const assignmentType = assignedCoupleAssignmentType(teamType);
  if (!assignmentType) return [];
  const couples = new Map<string, GroupPeopleDetail["assignedCouples"][number]>();
  for (const row of rows) {
    if (!row.counseling_case_id || !row.couple_group_id || !Array.isArray(row.assigned_teams)) continue;
    const direct = row.assigned_teams.some((assignment) => {
      if (!assignment || typeof assignment !== "object") return false;
      const candidate = assignment as { team_id?: unknown; assignment_type?: unknown };
      return candidate.team_id === teamId && candidate.assignment_type === assignmentType;
    });
    if (!direct) continue;
    couples.set(row.couple_group_id, {
      id: row.couple_group_id,
      caseId: row.counseling_case_id,
      name: row.couple_name,
      campus: row.campus_names?.length ? coupleCampusLabel(row.campus_names.map((name, index) => ({ name, campusId: row.campus_ids?.[index] ?? "" }))) : null,
      status: row.case_status as GroupPeopleDetail["counselingStatus"],
      assignedAt: null,
    });
  }
  return [...couples.values()];
}

function value(row: Row | null | undefined, key: string) {
  if (!row) return null;
  return typeof row[key] === "string" ? row[key] : null;
}

function rows(value: unknown) {
  return Array.isArray(value) ? value as Row[] : [];
}

async function asMember(profile: Row, invitationId?: string, memberPosition?: number | null): Promise<PeopleDetailMember> {
  const status = value(profile, "status");
  const roles = rows(profile.profile_roles)
    .map((role) => value(role, "role"))
    .filter((role): role is string => Boolean(role));

  return createDetailMember({
    id: value(profile, "id")!,
    firstName: value(profile, "first_name"),
    gender: value(profile, "gender") as "male" | "female" | null,
    lastName: value(profile, "last_name"),
    email: value(profile, "email"),
    phone: value(profile, "phone"),
    campusId: value(profile, "campus_id"),
    photoPath: value(profile, "photo_path"),
    photoUrl: await getProfilePhotoUrl(value(profile, "photo_path")),
    roles,
    status: status === "invited" || status === "password_required" || status === "onboarding" || status === "deactivated" ? status : "active",
    onboardingCompletedAt: value(profile, "onboarding_completed_at"),
    invitationId,
    member_position: memberPosition,
  });
}

export async function getPeopleDetail(recordId: string): Promise<PeopleDetail | null> {
  const supabase = await createServerSupabaseClient();
  const [groupResult, profileResult] = await Promise.all([
    supabase
      .from("groups")
      .select(peopleDetailGroupSelection)
      .eq("id", recordId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id,first_name,last_name,gender,email,phone,photo_path,status,onboarding_completed_at,updated_at,campus:campuses(id,name),profile_roles!profile_roles_profile_id_fkey(role)")
      .eq("id", recordId)
      .maybeSingle(),
  ]);

  if (groupResult.error || profileResult.error) {
    throw new Error("People detail data is unavailable");
  }

  if (groupResult.data) {
    return getGroupDetail(supabase, groupResult.data as unknown as Row);
  }

  if (!profileResult.data) return null;

  const profile = profileResult.data as unknown as Row;
  const invitationClient = supabase as unknown as { from(name: "invitations"): { select(columns: string): { eq(column: string, value: string): { maybeSingle(): Promise<{ data: Row | null; error: { message: string } | null }> } } } };
  const invitationResult = await invitationClient.from("invitations").select("id,status").eq("auth_user_id", value(profile, "id")!).maybeSingle();
  if (invitationResult.error) throw new Error("People detail data is unavailable");
  const member = await asMember(profile, value(invitationResult.data, "id") ?? undefined);
  const type = standaloneProfileRecordType(member.roles);
  if (!type) return null;
  const campus = profile.campus as Row | null;

  return {
    kind: "profile",
    id: value(profile, "id")!,
    type,
    name: member.name,
    campusId: campus ? value(campus, "id") : null,
    campus: campus ? value(campus, "name") : null,
    updatedAt: value(profile, "updated_at")!,
    member,
  } satisfies ProfilePeopleDetail;
}

/** Loads only a supervised team's identity and active member profiles for read-only workspace detail pages. */
export async function getSupervisedTeamDetail(recordId: string, expectedType: "coach_team" | "counselor_team"): Promise<GroupPeopleDetail | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("groups")
    .select("id,name,group_type,updated_at,campus:campuses(id,name),group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,gender,email,phone,campus_id,photo_path,status,onboarding_completed_at)),invitations(id,member_position,first_name,last_name,email,status)")
    .eq("id", recordId)
    .eq("group_type", expectedType as never)
    .eq("active", true)
    .maybeSingle();

  if (error) throw new Error("People detail data is unavailable");
  if (!data) return null;

  const group = data as unknown as Row;
  const type = groupRecordType(value(group, "group_type"));
  if (!type || (type !== "coaches" && type !== "counselors")) return null;
  const members = await Promise.all(rows(group.group_members)
    .filter((membership) => membership.ended_at === null && membership.profile)
    .map((membership) => asMember(membership.profile as Row, undefined, typeof membership.member_position === "number" ? membership.member_position : null)));
  const campus = group.campus as Row | null;

  return {
    kind: "group",
    id: value(group, "id")!,
    type,
    name: operationalTeamDisplayName(group) ?? value(group, "name")!,
    campusId: campus ? value(campus, "id") : null,
    campus: campus ? value(campus, "name") : null,
    updatedAt: value(group, "updated_at")!,
    members: orderStaffMembers(members),
    counselingStatus: null,
    activeAssignmentCount: 0,
    assignmentSummary: "Read-only supervisory view",
    coachAssignment: null,
    counselorAssignment: null,
    campusLeadAssignment: null,
    supervisionSummary: "Read-only supervisory view",
    operationalStatuses: [],
    assignedCouples: [],
  };
}

async function getGroupDetail(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, group: Row): Promise<GroupPeopleDetail | null> {
  const type = groupRecordType(value(group, "group_type"));
  if (!type) return null;

  const groupId = value(group, "id")!;
  const invitationClient = supabase as unknown as { from(name: "invitations"): { select(columns: string): { eq(column: string, value: string): Promise<{ data: unknown; error: { message: string } | null }> } } };
  const invitationResult = await invitationClient.from("invitations").select("id,auth_user_id,member_position,first_name,last_name,email,phone,gender,status,last_delivery_succeeded_at,delivery_error_category").eq("group_id", groupId);
  if (invitationResult.error) throw new Error("People detail data is unavailable");
  const invitations = rows(invitationResult.data);
  const invitationByProfileId = new Map(invitations.map((invitation) => [value(invitation, "auth_user_id"), value(invitation, "id")]));
  const intake = group.intake_requests as Row | null;
  const intakePeople = rows(intake?.intake_request_people).map((person) => ({ email: value(person, "email"), gender: value(person, "gender") }));
  const profileMembers = rows(group.group_members)
    .filter((membership) => membership.ended_at === null && membership.profile)
    .map((membership) => { const profile = membership.profile as Row; return asMember(profile, invitationByProfileId.get(value(profile, "id")) ?? undefined, typeof membership.member_position === "number" ? membership.member_position : null); });
  const resolvedProfileMembers = await Promise.all(profileMembers);
  const pendingMembers = invitations.filter((invitation) => value(invitation, "status") === "pending").map((invitation) => createPendingDetailMember({ id: value(invitation, "id")!, firstName: value(invitation, "first_name"), lastName: value(invitation, "last_name"), email: value(invitation, "email"), phone: value(invitation, "phone"), member_position: typeof invitation.member_position === "number" ? invitation.member_position : null, gender: (value(invitation, "gender") as "male" | "female" | null) ?? intakeGenderForInvitation(value(invitation, "email"), intakePeople), delivered: Boolean(value(invitation, "last_delivery_succeeded_at")), failed: Boolean(value(invitation, "delivery_error_category")) }));
  const members = type === "couples" ? orderCouplePartners([...resolvedProfileMembers, ...pendingMembers]) : orderStaffMembers([...resolvedProfileMembers, ...pendingMembers]);
  const [caseResult, assignmentResult, supervisionResult] = await Promise.all([
    type === "couples"
      ? supabase.from("counseling_cases").select("id,status,case_assignments(ended_at,assignment_type,assigned_group:groups!case_assignments_assigned_group_id_fkey(name,group_type,group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email)),invitations(id,member_position,first_name,last_name,email,status)),assigned_profile:profiles!case_assignments_assigned_profile_id_fkey(first_name,last_name,email))").eq("couple_group_id", groupId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    type === "couples"
      ? Promise.resolve({ data: [], error: null })
      : supabase.from("case_assignments").select("id,started_at,counseling_case:counseling_cases(id,status,couple_group:groups!counseling_cases_couple_group_id_fkey(id,name,campus:campuses(name),group_members(ended_at,profile:profiles(first_name,last_name,gender,email))))").eq("assigned_group_id", groupId).eq("assignment_type", assignedCoupleAssignmentType(type)!).is("ended_at", null),
    type === "coaches"
      ? supabase.from("supervision_assignments").select("id,counselor_group:groups!supervision_assignments_counselor_group_id_fkey(name,group_type,group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email)),invitations(id,member_position,first_name,last_name,email,status))").eq("coach_group_id", groupId).is("ended_at", null)
      : type === "counselors"
        ? supabase.from("supervision_assignments").select("id,coach_group:groups!supervision_assignments_coach_group_id_fkey(name,group_type,group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email)),invitations(id,member_position,first_name,last_name,email,status))").eq("counselor_group_id", groupId).is("ended_at", null)
        : Promise.resolve({ data: [], error: null }),
  ]);

  if (caseResult.error || assignmentResult.error || supervisionResult.error) {
    throw new Error("People detail data is unavailable");
  }

  const groupCase = caseResult.data as unknown as Row | null;
  const caseAssignments = rows(groupCase?.case_assignments).filter((assignment) => assignment.ended_at === null);
  const teamAssignments = (assignmentResult.data ?? []) as unknown as Row[];
  const supervision = (supervisionResult.data ?? []) as unknown as Row[];
  const hasCounselorAssignment = caseAssignments.some((assignment) => value(assignment, "assignment_type") === "counselor");
  const teamNames = type === "couples"
    ? caseAssignments.map((assignment) => { const assignedGroup = assignment.assigned_group as Row | null; const group = assignedGroup ? operationalTeamDisplayName(assignedGroup) ?? value(assignedGroup, "name") : null; if (group) return group; const profile = assignment.assigned_profile as Row | null; const name = [value(profile, "first_name"), value(profile, "last_name")].filter(Boolean).join(" ") || value(profile, "email"); return name ? `${name} · Campus Lead` : null; }).filter(Boolean) as string[]
    : [];
  const directAssignmentName = (assignmentType: "coach" | "counselor" | "campus_lead") => caseAssignments.filter((assignment) => value(assignment, "assignment_type") === assignmentType).map((assignment) => { const team = assignment.assigned_group as Row | null; return team ? operationalTeamDisplayName(team) ?? value(team, "name") : null; }).find(Boolean) ?? null;
  const coachAssignment = type === "couples" ? directAssignmentName("coach") : null;
  const counselorAssignment = type === "couples" ? caseAssignments.filter((assignment) => value(assignment, "assignment_type") === "counselor").map((assignment) => { const team = assignment.assigned_group as Row | null; return team ? operationalTeamDisplayName(team) ?? value(team, "name") : null; }).find(Boolean) ?? null : null;
  const campusLeadAssignment = type === "couples" ? directAssignmentName("campus_lead") : null;
  const supervisedNames = supervision.map((assignment) => { const team = (assignment.counselor_group ?? assignment.coach_group) as Row | null; return team ? operationalTeamDisplayName(team) ?? value(team, "name") : null; }).filter(Boolean) as string[];
  const assignedCouples = type === "coaches" || type === "counselors" || type === "campus_leads" ? teamAssignments.map((assignment) => { const counselingCase = assignment.counseling_case as Row | null; const couple = counselingCase?.couple_group as Row | null; const campus = couple?.campus as Row | null; const coupleMembers = rows(couple?.group_members).filter((member) => member.ended_at === null).map((member) => { const profile = member.profile as Row | null; return { firstName: value(profile, "first_name"), lastName: value(profile, "last_name"), email: value(profile, "email"), gender: value(profile, "gender") as "male" | "female" | null }; }); return { id: value(couple, "id")!, caseId: value(counselingCase, "id")!, name: coupleDisplayName(value(couple, "name"), coupleMembers, []), campus: value(campus, "name"), status: value(counselingCase, "status") as GroupPeopleDetail["counselingStatus"], assignedAt: value(assignment, "started_at") }; }).filter((couple) => couple.id && couple.caseId) : [];
  const activeAssignmentCount = type === "couples" ? caseAssignments.length : assignedCouples.length;
  const campus = group.campus as Row | null;
  const intakeName = intakeCoupleDisplayName(rows(intake?.intake_request_people).map((person) => ({ firstName: value(person, "first_name"), lastName: value(person, "last_name"), position: value(person, "person_position"), gender: value(person, "gender") as "male" | "female" | null })));

  return {
    kind: "group",
    id: groupId,
    type,
    name: type === "couples"
      ? coupleDisplayName(value(group, "name"), resolvedProfileMembers.map((member) => ({ firstName: member.firstName, lastName: member.lastName, email: member.email, gender: member.gender })), pendingMembers.map((member) => ({ firstName: member.firstName, lastName: member.lastName, email: member.email, gender: member.gender })), intakeName)
      : operationalTeamDisplayName({ ...group, invitations }) ?? value(group, "name")!,
    campusId: campus ? value(campus, "id") : null,
    campus: campus ? value(campus, "name") : null,
    updatedAt: value(group, "updated_at")!,
    members,
    counselingStatus: groupCase ? value(groupCase, "status") as GroupPeopleDetail["counselingStatus"] : null,
    activeAssignmentCount,
    assignmentSummary: (type === "couples" ? teamNames : assignedCouples.map(({ name }) => name)).join(", ") || "No active assignments",
    coachAssignment,
    counselorAssignment,
    campusLeadAssignment,
    supervisionSummary: supervisedNames.length ? supervisedNames.join(", ") : type === "couples" ? "Not applicable" : type === "coaches" ? "No Counselors Assigned" : "No Coach Assigned",
    operationalStatuses: groupOperationalStatuses({ type, members, activeAssignmentCount, hasCounselorAssignment, supervisionCount: supervision.length }),
    assignedCouples,
    intakeOrigin: intake && type === "couples" ? { id: value(intake, "id")!, name: intakeName, status: value(intake, "status")!, submittedAt: value(intake, "submitted_at") } : null,
  };
}
