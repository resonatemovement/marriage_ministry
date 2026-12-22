import "server-only";

import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { coachCaseScope, type CoachCaseAssignment, type CoachCaseScope } from "./coach-case-scope";
import { operationalTeamDisplayName } from "@/features/people/types";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { createDetailMember, createPendingDetailMember, groupRecordType, type GroupPeopleDetail } from "@/features/people/detail-model";
import { orderStaffMembers } from "@/features/people/team-member-order";

type Row = Record<string, unknown>;
const value = (row: Row | null | undefined, key: string) => typeof row?.[key] === "string" ? row[key] as string : null;

export type CoachCounselor = { id: string; name: string; campus: string | null };
export type WorkspaceTeamRelationship = { id: string; name: string; campus: string | null; relationshipType: "campus_lead" | "coach" | "counselor"; href: string };

async function getEffectiveCoachProfileId() {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || !identity.roles.includes("coach")) {
    throw new Error("Workspace team data is unavailable");
  }
  return identity.id;
}

async function getActiveCoachTeamIds(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, profileId: string): Promise<string[]> {
  const teamsResult = await supabase
    .from("groups")
    .select("id,group_members!inner(profile_id,ended_at)")
    .eq("group_type", "coach_team" as never)
    .eq("active", true)
    .eq("group_members.profile_id", profileId)
    .is("group_members.ended_at", null);
  if (teamsResult.error) throw new Error("Workspace team data is unavailable");
  return (teamsResult.data ?? []).map((team) => team.id);
}

/** Returns only the active operational team IDs needed for this user's scoped workspace subscription. */
export async function getCurrentWorkspaceRealtimeTeamIds(workspace: "coach" | "counselor"): Promise<string[]> {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || identity.isImpersonating || !identity.roles.includes(workspace)) return [];

  const supabase = await createServerSupabaseClient();
  if (workspace === "coach") return getActiveCoachTeamIds(supabase, identity.id);

  const result = await supabase.from("groups")
    .select("id,group_members!inner(profile_id,ended_at)")
    .eq("group_type", "counselor_team" as never)
    .eq("active", true)
    .eq("group_members.profile_id", identity.id)
    .is("group_members.ended_at", null);
  if (result.error) throw new Error("Workspace team data is unavailable");
  return (result.data ?? []).map((team) => team.id);
}

/** Resolves only the server-verified Coach's direct counseling Case scope. */
export async function getCurrentCoachCaseScope(): Promise<CoachCaseScope> {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCoachProfileId();

  const activeCoachTeamIds = await getActiveCoachTeamIds(supabase, profileId);
  if (!activeCoachTeamIds.length) return { caseIds: [], coupleContactCaseIds: [] };

  const assignmentsResult = await supabase
    .from("case_assignments")
    .select("counseling_case_id,assigned_group_id,assignment_type,ended_at")
    .in("assigned_group_id", activeCoachTeamIds)
    .eq("assignment_type", "counselor")
    .is("ended_at", null);
  if (assignmentsResult.error) throw new Error("Workspace Case assignments are unavailable");

  return coachCaseScope((assignmentsResult.data ?? []) as CoachCaseAssignment[], activeCoachTeamIds);
}

/** Resolves active Counselor-team Cases for the server-verified selected profile. */
export async function getCounselorCaseScope(profileId: string): Promise<CoachCaseScope> {
  const supabase = await createServerSupabaseClient();
  const teamsResult = await supabase.from("groups")
    .select("id,group_members!inner(profile_id,ended_at)")
    .eq("group_type", "counselor_team" as never)
    .eq("active", true)
    .eq("group_members.profile_id", profileId)
    .is("group_members.ended_at", null);
  if (teamsResult.error) throw new Error("Workspace team data is unavailable");
  const activeTeamIds = (teamsResult.data ?? []).map(({ id }) => id);
  if (!activeTeamIds.length) return { caseIds: [], coupleContactCaseIds: [] };

  const assignments = await supabase.from("case_assignments")
    .select("counseling_case_id,assigned_group_id,assignment_type,ended_at")
    .in("assigned_group_id", activeTeamIds)
    .eq("assignment_type", "counselor")
    .is("ended_at", null);
  if (assignments.error) throw new Error("Workspace Case assignments are unavailable");
  return coachCaseScope((assignments.data ?? []) as CoachCaseAssignment[], activeTeamIds, ["counselor"]);
}

async function getEffectiveCampusLeadProfileId() {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || !identity.roles.includes("campus_lead")) {
    throw new Error("Workspace team data is unavailable");
  }
  return identity.id;
}

async function getActiveCampusLeadTeamIds(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, profileId: string) {
  const result = await supabase
    .from("groups")
    .select("id,group_members!inner(profile_id,ended_at)")
    .eq("group_type", "campus_lead_team" as never)
    .eq("active", true)
    .eq("group_members.profile_id", profileId)
    .is("group_members.ended_at", null);
  if (result.error) throw new Error("Workspace team data is unavailable");
  return (result.data ?? []).map((team) => team.id);
}

/** Resolves only active Counselor-of-record Cases directly assigned to the Campus Lead's own team. */
export async function getCurrentCampusLeadCaseScope(): Promise<CoachCaseScope> {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCampusLeadProfileId();
  const activeTeamIds = await getActiveCampusLeadTeamIds(supabase, profileId);
  if (!activeTeamIds.length) return { caseIds: [], coupleContactCaseIds: [] };

  const assignmentsResult = await supabase
    .from("case_assignments")
    .select("counseling_case_id,assigned_group_id,assignment_type,ended_at")
    .in("assigned_group_id", activeTeamIds)
    .eq("assignment_type", "counselor")
    .is("ended_at", null);
  if (assignmentsResult.error) throw new Error("Workspace Case assignments are unavailable");

  return coachCaseScope((assignmentsResult.data ?? []) as CoachCaseAssignment[], activeTeamIds, ["counselor"]);
}

/** Lists only Counselor teams actively supervised by the server-verified Coach's active team. */
export async function getCurrentCoachCounselors(): Promise<CoachCounselor[]> {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCoachProfileId();

  const coachTeamIds = await getActiveCoachTeamIds(supabase, profileId);
  if (!coachTeamIds.length) return [];

  const assignmentsResult = await supabase
    .from("supervision_assignments")
    .select("counselor_group:groups!supervision_assignments_counselor_group_id_fkey(id,name,group_type,active,campus:campuses(name),group_members(ended_at,member_position,profile:profiles(first_name,last_name)),invitations(id,member_position,first_name,last_name,email,status))")
    .in("coach_group_id", coachTeamIds)
    .is("ended_at", null);
  if (assignmentsResult.error) {
    console.error("[Coach Workspace] Counselor team query failed", {
      code: assignmentsResult.error.code,
      message: assignmentsResult.error.message,
      details: assignmentsResult.error.details,
      hint: assignmentsResult.error.hint,
    });
    throw new Error("Workspace team data is unavailable");
  }

  const candidateTeams = (assignmentsResult.data ?? [])
    .map((assignment) => {
      const team = (assignment as unknown as Row).counselor_group as Row | null;
      const campus = team?.campus as Row | null;
      if (!team || value(team, "group_type") !== "counselor_team" || team.active !== true) return null;
      const id = value(team, "id");
      const name = operationalTeamDisplayName(team) ?? value(team, "name");
      return id && name ? { id, name, campus: value(campus, "name") } : null;
    });
  return candidateTeams.filter((team): team is NonNullable<typeof team> => team !== null).sort((left, right) => left.name.localeCompare(right.name));
}

/** Reads the effective staff member's same-campus Campus Lead and direct supervision relationships. */
export async function getCurrentWorkspaceTeamRelationships(workspace: "coach" | "counselor" | "campus_lead"): Promise<WorkspaceTeamRelationship[]> {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || identity.isImpersonating || !identity.roles.includes(workspace)) return [];

  const supabase = await createServerSupabaseClient();
  if (workspace === "campus_lead") return [];
  const rpc = supabase as unknown as { rpc(name: "get_current_workspace_team_relationships", args: { target_workspace: "coach" | "counselor" }): Promise<{ data: { relationship_type: string; team_id: string; group_type: string; team_name: string | null; campus_name: string | null; group_members: unknown; invitations: unknown }[] | null; error: { message: string } | null }> };
  const { data, error } = await rpc.rpc("get_current_workspace_team_relationships", { target_workspace: workspace });
  if (error) return [];

  return (data ?? []).flatMap((row) => {
    if (row.relationship_type !== "campus_lead" && row.relationship_type !== "coach" && row.relationship_type !== "counselor") return [];
    const profiles = Array.isArray(row.group_members) ? row.group_members as Row[] : [];
    const invitations = Array.isArray(row.invitations) ? row.invitations as Row[] : [];
    const profileRows = profiles.flatMap((membership) => {
      const profile = membership.profile as Row | null;
      return profile ? [{ ...membership, profile }] : [];
    });
    const name = operationalTeamDisplayName({ group_type: row.group_type, name: row.team_name, group_members: profileRows, invitations }) ?? row.team_name;
    const href = workspace === "coach" && row.relationship_type === "counselor" ? `/workspace/counselors/${row.team_id}` : `/workspace/relationships/${row.team_id}`;
    return name ? [{ id: row.team_id, name, campus: row.campus_name, relationshipType: row.relationship_type as WorkspaceTeamRelationship["relationshipType"], href }] : [];
  });
}

/** Loads full contact cards only after the requested team appears in the caller's authorized relationship projection. */
export async function getCurrentWorkspaceRelationshipDetail(workspace: "coach" | "counselor", teamId: string): Promise<GroupPeopleDetail | null> {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || identity.isImpersonating || !identity.roles.includes(workspace)) return null;

  const supabase = await createServerSupabaseClient();
  const rpc = supabase as unknown as { rpc(name: "get_current_workspace_team_relationship_profile", args: { target_workspace: "coach" | "counselor"; target_team_id: string }): Promise<{ data: { relationship_type: string; team_id: string; group_type: string; team_name: string; campus_id: string | null; campus_name: string | null; updated_at: string; members: unknown; invitations: unknown }[] | null; error: { message: string } | null }> };
  const { data, error } = await rpc.rpc("get_current_workspace_team_relationship_profile", { target_workspace: workspace, target_team_id: teamId });
  const row = data?.[0];
  if (error || !row || row.team_id !== teamId) return null;

  const type = groupRecordType(row.group_type);
  if (!type || (type !== "campus_leads" && type !== "coaches" && type !== "counselors")) return null;
  const members = await Promise.all((Array.isArray(row.members) ? row.members as Row[] : []).map(async (profile) => createDetailMember({
    id: value(profile, "id")!, firstName: value(profile, "first_name"), lastName: value(profile, "last_name"),
    gender: value(profile, "gender") as "male" | "female" | null, email: value(profile, "email"), phone: value(profile, "phone"),
    campusId: value(profile, "campus_id"), photoPath: value(profile, "photo_path"), photoUrl: await getProfilePhotoUrl(value(profile, "photo_path")), roles: [type === "campus_leads" ? "campus_lead" : type === "coaches" ? "coach" : "counselor"],
    status: (value(profile, "status") ?? "active") as "invited" | "password_required" | "onboarding" | "active" | "deactivated",
    onboardingCompletedAt: value(profile, "onboarding_completed_at"), member_position: typeof profile.member_position === "number" ? profile.member_position : null,
  })));
  const invitations = Array.isArray(row.invitations) ? row.invitations as Row[] : [];
  const pendingMembers = invitations.filter((invite) => value(invite, "status") === "pending").map((invite) => createPendingDetailMember({
    id: value(invite, "id")!, firstName: value(invite, "first_name"), lastName: value(invite, "last_name"), email: value(invite, "email"), phone: value(invite, "phone"),
    gender: value(invite, "gender") as "male" | "female" | null,
    member_position: typeof invite.member_position === "number" ? invite.member_position : null,
    delivered: false, failed: false, deliveryKnown: false,
  }));
  const orderedMembers = orderStaffMembers([...members, ...pendingMembers]);
  const teamName = operationalTeamDisplayName({ group_type: row.group_type, name: row.team_name, group_members: members.map((member) => ({ ended_at: null, member_position: member.member_position, profile: { id: member.id, first_name: member.firstName, last_name: member.lastName, email: member.email } })), invitations }) ?? row.team_name;
  return {
    kind: "group", id: row.team_id, type, name: teamName, campusId: row.campus_id, campus: row.campus_name,
    campusIds: row.campus_id ? [row.campus_id] : [], updatedAt: row.updated_at, members: orderedMembers, counselingStatus: null,
    activeAssignmentCount: 0, assignmentSummary: "Read-only relationship profile", coachAssignment: null, counselorAssignment: null,
    campusLeadAssignment: null, supervisionSummary: "Read-only relationship profile",
    operationalStatuses: [],
    assignedCouples: [],
  };
}

/** Team IDs available to the effective Campus Lead through active campus affiliation. */
export async function getCurrentCampusLeadTeamScope() {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCampusLeadProfileId();
  const ownTeamIds = await getActiveCampusLeadTeamIds(supabase, profileId);
  const assignmentClient = supabase as unknown as { from(table: "campus_lead_assignments"): { select(columns: string): { eq(column: string, value: string): { is(column: string, value: null): Promise<{ data: { campus_id: string; campuses: { active: boolean } | null }[] | null; error: { message: string } | null }> } } } };
  const campusesResult = await assignmentClient.from("campus_lead_assignments").select("campus_id,campuses!inner(active)").eq("profile_id", profileId).is("ended_at", null);
  if (campusesResult.error) throw new Error("Workspace team data is unavailable");
  const campusIds = [...new Set((campusesResult.data ?? []).filter(({ campuses }) => campuses?.active).map(({ campus_id }) => campus_id))];
  if (!campusIds.length) return { ownTeamIds, coachTeamIds: [], counselorTeamIds: [] };
  const teamResult = await supabase.from("groups").select("id,group_type").in("campus_id", campusIds).eq("active", true).in("group_type", ["coach_team", "counselor_team"] as never[]);
  if (teamResult.error) throw new Error("Workspace team data is unavailable");
  const coachTeamIds = (teamResult.data ?? []).flatMap((team) => team.group_type === "coach_team" ? [team.id] : []);
  const counselorTeamIds = (teamResult.data ?? []).flatMap((team) => team.group_type === "counselor_team" ? [team.id] : []);
  return { ownTeamIds, coachTeamIds, counselorTeamIds };
}
