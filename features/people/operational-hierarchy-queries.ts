import "server-only";

import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { operationalTeamDisplayName } from "./types";
import { getCounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";
import { getCurrentWorkspaceRelationshipDetail, getCurrentWorkspaceTeamRelationships, getCurrentWorkspaceRealtimeTeamIds } from "@/features/counseling-sessions/workspace-queries";
import type { GroupPeopleDetail } from "./detail-model";

import { buildOperationalHierarchy, type OperationalHierarchy, type OperationalHierarchyTeam } from "./operational-hierarchy-model";

type Row = Record<string, unknown>;
const value = (row: Row | null | undefined, key: string) => typeof row?.[key] === "string" ? row[key] as string : null;

function hierarchyRole(groupType: string | null): OperationalHierarchyTeam["role"] | null {
  return groupType === "campus_lead_team" ? "campus_lead" : groupType === "coach_team" ? "coach" : groupType === "counselor_team" ? "counselor" : null;
}

function workspaceTeamHref(workspace: "coach" | "counselor", role: OperationalHierarchyTeam["role"], id: string) {
  if (role === "campus_lead") return `/workspace/relationships/${id}`;
  if (role === "counselor") return workspace === "coach" ? `/workspace/counselors/${id}` : "/workspace";
  return workspace === "coach" ? "/workspace" : `/workspace/relationships/${id}`;
}

function relationshipTeam(detail: GroupPeopleDetail, workspace: "coach" | "counselor"): OperationalHierarchyTeam | null {
  const role = detail.type === "campus_leads" ? "campus_lead" : detail.type === "coaches" ? "coach" : detail.type === "counselors" ? "counselor" : null;
  if (!role) return null;
  return {
    id: detail.id,
    name: detail.name,
    campusId: detail.campusId,
    campus: detail.campus,
    href: workspaceTeamHref(workspace, role, detail.id),
    role,
    photoUrl: detail.members.find((member) => !member.pending)?.photoUrl ?? null,
  };
}

/** Builds the existing hierarchy dialog from the staff member's own team and authorized relationship projections. */
export async function getCurrentWorkspaceOperationalHierarchy(workspace: "coach" | "counselor"): Promise<OperationalHierarchy> {
  const ownTeamIds = await getCurrentWorkspaceRealtimeTeamIds(workspace);
  if (!ownTeamIds.length) return { campuses: [] };
  const supabase = await createServerSupabaseClient();
  const [ownTeamsResult, relationships] = await Promise.all([
    supabase.from("groups").select("id,name,group_type,campus_id,campus:campuses(name),group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email,photo_path)),invitations(id,member_position,first_name,last_name,email,status)").in("id", ownTeamIds).eq("active", true),
    getCurrentWorkspaceTeamRelationships(workspace),
  ]);
  if (ownTeamsResult.error) throw new Error("Operational hierarchy is unavailable");

  const ownTeamRows = (ownTeamsResult.data ?? []) as unknown as Row[];
  const ownTeamsWithMissing = await Promise.all(ownTeamRows.map(async (row) => {
    const id = value(row, "id");
    const role = hierarchyRole(value(row, "group_type"));
    if (!id || !role || role !== workspace) return null;
    const campus = row.campus as Row | null;
    const memberships = Array.isArray(row.group_members) ? row.group_members as Row[] : [];
    const firstMember = memberships.filter((member) => member.ended_at === null).sort((left, right) => Number(left.member_position ?? 99) - Number(right.member_position ?? 99))[0];
    const profile = firstMember?.profile as Row | null;
    return {
      id,
      name: operationalTeamDisplayName(row) ?? value(row, "name") ?? "Team",
      campusId: value(row, "campus_id"),
      campus: value(campus, "name"),
      href: "/workspace",
      role,
      photoUrl: await getProfilePhotoUrl(value(profile, "photo_path")),
    } satisfies OperationalHierarchyTeam;
  }));
  const ownTeams = ownTeamsWithMissing.filter((team): team is NonNullable<typeof team> => team !== null);
  const campusIds = new Set(ownTeams.map(({ campusId }) => campusId).filter((id): id is string => Boolean(id)));
  const relatedDetails = await Promise.all(relationships.map(({ id }) => getCurrentWorkspaceRelationshipDetail(workspace, id)));
  const relatedTeams = relatedDetails.flatMap((detail) => {
    if (!detail || !detail.campusId || !campusIds.has(detail.campusId)) return [];
    const team = relationshipTeam(detail, workspace);
    return team ? [team] : [];
  });
  const teams = [...new Map([...ownTeams, ...relatedTeams].map((team) => [team.id, team])).values()];
  const counselorIds = workspace === "coach" ? new Set(relatedTeams.filter(({ role }) => role === "counselor").map(({ id }) => id)) : new Set<string>();
  const progressIds = new Set([...ownTeams.map(({ id }) => id), ...counselorIds]);
  const teamsWithProgress = await Promise.all(teams.map(async (team) => progressIds.has(team.id) ? { ...team, progress: await getCounselingOversightProgress(team.id) } : team));
  const ownCounselorIds = workspace === "counselor" ? new Set(ownTeams.filter(({ role }) => role === "counselor").map(({ id }) => id)) : new Set<string>();
  const coachIds = workspace === "counselor" ? relatedTeams.filter(({ role }) => role === "coach").map(({ id }) => id) : ownTeams.filter(({ role }) => role === "coach").map(({ id }) => id);
  const links = workspace === "coach"
    ? [...counselorIds].flatMap((counselorId) => coachIds.map((coachId) => ({ coachId, counselorId })))
    : coachIds.flatMap((coachId) => [...ownCounselorIds].map((counselorId) => ({ coachId, counselorId })));
  return buildOperationalHierarchy(teamsWithProgress, links);
}

export async function getOperationalHierarchy(campusIds: string[]): Promise<OperationalHierarchy> {
  const scopedCampusIds = [...new Set(campusIds.filter(Boolean))];
  if (scopedCampusIds.length === 0) return { campuses: [] };
  const supabase = await createServerSupabaseClient();
  const [teamsResult, coachCounselorResult] = await Promise.all([
    supabase.from("groups").select("id,name,group_type,campus_id,campus:campuses(name),group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email,photo_path)),invitations(id,member_position,first_name,last_name,email,status)").in("group_type", ["campus_lead_team", "coach_team", "counselor_team"] as never[]).eq("active", true).in("campus_id", scopedCampusIds),
    supabase.from("supervision_assignments").select("coach_group_id,counselor_group_id").is("ended_at", null),
  ]);
  if (teamsResult.error || coachCounselorResult.error) throw new Error("Operational hierarchy is unavailable");
  const teams = await Promise.all(((teamsResult.data ?? []) as unknown as Row[]).map(async (row): Promise<OperationalHierarchyTeam> => {
    const members = Array.isArray(row.group_members) ? row.group_members as Row[] : [];
    const profile = members.find((member) => member.ended_at === null)?.profile as Row | undefined;
    const campus = row.campus as Row | null;
    const role = row.group_type === "campus_lead_team" ? "campus_lead" : row.group_type === "coach_team" ? "coach" : "counselor";
    return { id: value(row, "id")!, name: operationalTeamDisplayName(row) ?? value(row, "name")!, campusId: value(row, "campus_id"), campus: value(campus, "name"), role, photoUrl: await getProfilePhotoUrl(value(profile, "photo_path")) };
  }));
  const teamsWithProgress = await Promise.all(teams.map(async (team) => ({ ...team, progress: await getCounselingOversightProgress(team.id) })));
  return buildOperationalHierarchy(teamsWithProgress, ((coachCounselorResult.data ?? []) as Row[]).map((row) => ({ coachId: value(row, "coach_group_id")!, counselorId: value(row, "counselor_group_id")! })));
}
