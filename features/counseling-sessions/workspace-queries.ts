import "server-only";

import { getRequestIdentity } from "@/lib/auth/request-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { coachCaseScope, type CoachCaseAssignment, type CoachCaseScope } from "./coach-case-scope";
import { operationalTeamDisplayName } from "@/features/people/types";

type Row = Record<string, unknown>;
const value = (row: Row | null | undefined, key: string) => typeof row?.[key] === "string" ? row[key] as string : null;

export type CampusLeadCoach = { id: string; name: string; campus: string | null };
export type CoachCounselor = { id: string; name: string; campus: string | null };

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
    .select("counselor_group:groups!supervision_assignments_counselor_group_id_fkey(id,name,group_type,active,campus:campuses(name),group_members(ended_at,profile:profiles(first_name,last_name,email)),invitations(first_name,last_name,email,status))")
    .in("coach_group_id", coachTeamIds)
    .is("ended_at", null);
  if (assignmentsResult.error) throw new Error("Workspace team data is unavailable");

  return (assignmentsResult.data ?? [])
    .flatMap((assignment) => {
      const team = (assignment as unknown as Row).counselor_group as Row | null;
      const campus = team?.campus as Row | null;
      if (!team || value(team, "group_type") !== "counselor_team" || team.active !== true) return [];
      const id = value(team, "id");
      const name = operationalTeamDisplayName(team) ?? value(team, "name");
      return id && name ? [{ id, name, campus: value(campus, "name") }] : [];
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

/** Reads only the signed-in Campus Lead's active Coach-team assignments; RLS remains authoritative. */
export async function getCurrentCampusLeadCoaches(): Promise<CampusLeadCoach[]> {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCampusLeadProfileId();
  const leadTeamIds = await getActiveCampusLeadTeamIds(supabase, profileId);
  if (!leadTeamIds.length) return [];

  const coachesResult = await supabase
    .from("campus_lead_coach_assignments")
    .select("coach_group:groups!campus_lead_coach_assignments_coach_group_id_fkey(id,name,group_type,active,campus:campuses(name),group_members(ended_at,profile:profiles(first_name,last_name,email)),invitations(first_name,last_name,email,status))")
    .in("campus_lead_group_id", leadTeamIds)
    .is("ended_at", null);
  if (coachesResult.error) throw new Error("Workspace team data is unavailable");

  return (coachesResult.data ?? [])
    .flatMap((assignment) => {
      const coach = (assignment as unknown as Row).coach_group as Row | null;
      const campus = coach?.campus as Row | null;
      if (!coach || value(coach, "group_type") !== "coach_team" || coach.active === false) return [];
      const id = value(coach, "id");
      const name = operationalTeamDisplayName(coach) ?? value(coach, "name");
      return id && name ? [{ id, name, campus: value(campus, "name") }] : [];
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

/** Team IDs reachable through the effective Lead's active supervision chain. */
export async function getCurrentCampusLeadTeamScope() {
  const supabase = await createServerSupabaseClient();
  const profileId = await getEffectiveCampusLeadProfileId();
  const ownTeamIds = await getActiveCampusLeadTeamIds(supabase, profileId);
  if (!ownTeamIds.length) return { ownTeamIds: [], coachTeamIds: [], counselorTeamIds: [] };
  const coachResult = await supabase.from("campus_lead_coach_assignments")
    .select("coach_group_id,coach_group:groups!campus_lead_coach_assignments_coach_group_id_fkey(id,active,group_type)")
    .in("campus_lead_group_id", ownTeamIds)
    .is("ended_at", null);
  if (coachResult.error) throw new Error("Workspace team data is unavailable");
  const coachTeamIds = (coachResult.data ?? []).flatMap((row) => {
    const team = (row as unknown as Row).coach_group as Row | null;
    return team?.active === true && value(team, "group_type") === "coach_team" ? [row.coach_group_id] : [];
  });
  if (!coachTeamIds.length) return { ownTeamIds, coachTeamIds: [], counselorTeamIds: [] };
  const counselorResult = await supabase.from("supervision_assignments")
    .select("counselor_group_id,counselor_group:groups!supervision_assignments_counselor_group_id_fkey(id,active,group_type)")
    .in("coach_group_id", coachTeamIds)
    .is("ended_at", null);
  if (counselorResult.error) throw new Error("Workspace team data is unavailable");
  const counselorTeamIds = (counselorResult.data ?? []).flatMap((row) => {
    const team = (row as unknown as Row).counselor_group as Row | null;
    return team?.active === true && value(team, "group_type") === "counselor_team" ? [row.counselor_group_id] : [];
  });
  return { ownTeamIds, coachTeamIds: [...new Set(coachTeamIds)], counselorTeamIds: [...new Set(counselorTeamIds)] };
}
