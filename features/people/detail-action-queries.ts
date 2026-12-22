import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";

import type { PeopleDetail } from "./detail-model";
import { eligibleCoupleAssignmentTeams, eligibleCoupleOptions, eligibleUnassignedCounselorCoupleOptions, isAssignmentReadyCouple, isOperationalTeamReady, teamsShareCampus, type PeopleDetailActionContext, type TeamOption } from "./detail-actions-model";
import { coupleDisplayName, operationalTeamDisplayName } from "./types";
import { getCampusLeadCampusIds } from "@/features/campus-lead/oversight-queries";
import { getAuthorizedCoupleCampuses } from "./couple-campuses";

type Row = Record<string, unknown>;
const readinessProfileSelection = "status,onboarding_completed_at,first_name,last_name,gender,email,campus_id,phone,photo_path";
const teamDisplaySelection = "group_members(ended_at,member_position,profile:profiles(id,first_name,last_name,email)),invitations(id,member_position,first_name,last_name,email,status)";
type CampusLeadAssignmentCandidate = {
  couple_group_id: string;
  group_name: string;
  assignment_eligible: boolean;
  partners: Array<{ firstName: string | null; lastName: string | null; gender: "male" | "female" | null }>;
};
type CampusTeamDirectoryRow = { team_id: string; team_type: string; campus_id: string; team_name: string; active_members: Array<{ member_position?: number | null; account_status: string; onboarding_completed_at: string | null; first_name: string | null; last_name: string | null; email: string | null; phone: string | null; photo_path: string | null }>; pending_invitations: unknown[] };

function campusDirectoryTeams(rows: CampusTeamDirectoryRow[], campusNames: ReadonlyMap<string, string>): TeamOption[] {
  return rows.filter((team) => team.team_type === "coach_team" || team.team_type === "counselor_team").filter((team) => isOperationalTeamReady(team.active_members.map((profile) => ({ ended_at: null, profile: { status: profile.account_status, onboarding_completed_at: profile.onboarding_completed_at, first_name: profile.first_name, last_name: profile.last_name, email: profile.email, phone: profile.phone, photo_path: profile.photo_path, campus_id: team.campus_id } })), team.pending_invitations.length ? ["pending"] : [])).map((team) => ({ id: team.team_id, name: operationalTeamDisplayName({ group_type: team.team_type, name: team.team_name, group_members: team.active_members.map((member) => ({ ended_at: null, member_position: member.member_position ?? null, profile: { first_name: member.first_name, last_name: member.last_name, email: member.email } })), invitations: team.pending_invitations }) ?? team.team_name, campus: campusNames.get(team.campus_id) ?? null, campusId: team.campus_id, type: team.team_type === "coach_team" ? "coach" : "counselor", active: true }));
}

function value(row: Row | null | undefined, key: string) {
  return typeof row?.[key] === "string" ? row[key] as string : null;
}

function rows(value: unknown) {
  return Array.isArray(value) ? value as Row[] : [];
}

function asTeamOption(row: Row): TeamOption {
  const campus = row.campus as Row | null;
  return { id: value(row, "id")!, name: operationalTeamDisplayName(row) ?? value(row, "name")!, campus: value(campus, "name"), campusId: value(campus, "id"), type: row.group_type === "coach_team" ? "coach" : row.group_type === "counselor_team" ? "counselor" : "campus_lead", active: row.active !== false };
}

function counselorTeamsFromSupervisionRows(rows: Row[]) {
  return rows.map((assignment) => {
    const team = assignment.counselor_group as Row;
    const caseAssignments = rowsOf(team.case_assignments);
    return {
      ...asTeamOption(team),
      ...(Array.isArray(team.case_assignments) ? { caseCount: caseAssignments.filter((caseAssignment) => caseAssignment.ended_at === null && value(caseAssignment, "assignment_type") === "counselor").length } : {}),
    };
  });
}

function rowsOf(input: unknown) {
  return Array.isArray(input) ? input as Row[] : [];
}

function readyTeamOptions(rows: Row[]) {
  return rows.filter((team) => isOperationalTeamReady((Array.isArray(team.group_members) ? team.group_members : []) as Array<{ ended_at?: string | null; profile?: { status?: string | null; onboarding_completed_at?: string | null } | null }>, (Array.isArray(team.invitations) ? team.invitations : []).map((invitation) => value(invitation as Row, "status") ?? ""))).map((team) => asTeamOption(team));
}

export async function getPeopleDetailActionContext(detail: PeopleDetail, mode: "admin" | "campus_lead" = "admin"): Promise<PeopleDetailActionContext> {
  const supabase = await createServerSupabaseClient();
  const { data: claims } = await supabase.auth.getClaims();
  const currentProfileId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null;
  const campusLeadCouple = mode === "campus_lead" && detail.kind === "group" && detail.type === "couples" && Boolean(detail.campusId);
  const actorCampuses = mode === "campus_lead" ? await getCampusLeadCampusIds() : [];
  const scopedCoupleCampuses = campusLeadCouple ? (detail.kind === "group" ? (detail.campusIds ?? [detail.campusId!]).filter((campusId) => actorCampuses.includes(campusId)) : []) : [];
  const [campusesResult, counselorResult, coachResult, currentResult, selfTeamResult, couplesResult, coupleInvitationsResult, campusLeadsResult, coupleReadinessResult, coupleReadinessInvitationsResult, campusLeadCandidatesResult, campusDirectoryResult] = await Promise.all([
    supabase.from("campuses").select("id,name,active").order("name"),
    campusLeadCouple ? Promise.resolve({ data: [], error: null }) : supabase.from("groups").select(`id,name,group_type,active,campus:campuses(id,name),group_members(ended_at,member_position,profile:profiles(${readinessProfileSelection})),invitations(id,member_position,first_name,last_name,email,status)`).eq("group_type", "counselor_team").eq("active", true).order("name"),
    campusLeadCouple ? Promise.resolve({ data: [], error: null }) : supabase.from("groups").select(`id,name,group_type,active,campus:campuses(id,name),group_members(ended_at,member_position,profile:profiles(${readinessProfileSelection})),invitations(id,member_position,first_name,last_name,email,status)`).eq("group_type", "coach_team").eq("active", true).order("name"),
    detail.kind !== "group" || campusLeadCouple
      ? Promise.resolve({ data: null, error: null })
      : detail.type === "couples"
        ? supabase.from("counseling_cases").select(`case_assignments(ended_at,assignment_type,assigned_group:groups!case_assignments_assigned_group_id_fkey(id,name,group_type,active,campus:campuses(name),${teamDisplaySelection}),assigned_profile:profiles!case_assignments_assigned_profile_id_fkey(id,first_name,last_name,email,campus:campuses(name)))`).eq("couple_group_id", detail.id).maybeSingle()
        : detail.type === "counselors"
          ? supabase.from("supervision_assignments").select(`ended_at,coach_group:groups!supervision_assignments_coach_group_id_fkey(id,name,group_type,active,campus:campuses(name),${teamDisplaySelection})`).eq("counselor_group_id", detail.id).is("ended_at", null).maybeSingle()
          : detail.type === "coaches"
          ? supabase.from("supervision_assignments").select(`ended_at,counselor_group:groups!supervision_assignments_counselor_group_id_fkey(id,name,group_type,active,campus:campuses(name),${teamDisplaySelection},case_assignments!case_assignments_assigned_group_id_fkey(assignment_type,ended_at))`).eq("coach_group_id", detail.id).is("ended_at", null)
            : Promise.resolve({ data: null, error: null }),
    mode === "campus_lead" && currentProfileId ? supabase.from("groups").select(`id,name,group_type,active,campus:campuses(id,name),group_members!inner(profile_id,ended_at,member_position,profile:profiles(${readinessProfileSelection})),invitations(id,member_position,first_name,last_name,email,status)`).eq("group_type", "campus_lead_team" as "couple").eq("active", true).eq("group_members.profile_id", currentProfileId).is("group_members.ended_at", null).maybeSingle() : Promise.resolve({ data: null, error: null }),
    mode === "admin" && detail.kind === "group" && ["coaches", "counselors", "campus_leads"].includes(detail.type) ? supabase.from("groups").select(`id,name,group_members(ended_at,member_position,profile:profiles(${readinessProfileSelection})),counseling_cases(case_assignments(assignment_type,assigned_group_id,ended_at))`).eq("group_type", "couple").eq("active", true).order("name") : Promise.resolve({ data: [], error: null }),
    mode === "admin" && detail.kind === "group" && ["coaches", "counselors", "campus_leads"].includes(detail.type) ? (supabase as unknown as { from: (table: "invitations") => { select: (columns: string) => Promise<{ data: Array<{ group_id: string; status: string }> | null; error: { message: string } | null }> } }).from("invitations").select("group_id,status") : Promise.resolve({ data: [], error: null }),
    mode === "admin" && detail.kind === "group" && ["couples", "counselors"].includes(detail.type) ? supabase.from("groups").select(`id,name,group_type,active,campus:campuses(id,name),group_members(ended_at,member_position,profile:profiles(id,${readinessProfileSelection},profile_roles!profile_roles_profile_id_fkey(role),campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at))),invitations(id,member_position,first_name,last_name,email,status)`).eq("group_type", "campus_lead_team" as "couple").eq("active", true).order("name") : Promise.resolve({ data: [], error: null }),
    !campusLeadCouple && detail.kind === "group" && detail.type === "couples" ? supabase.from("groups").select(`group_members(ended_at,member_position,profile:profiles(${readinessProfileSelection}))`).eq("id", detail.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    !campusLeadCouple && detail.kind === "group" && detail.type === "couples" ? (supabase as unknown as { from: (table: "invitations") => { select: (columns: string) => { eq: (column: string, value: string) => Promise<{ data: Array<{ status: string }> | null; error: { message: string } | null }> } } }).from("invitations").select("status").eq("group_id", detail.id) : Promise.resolve({ data: [], error: null }),
    mode === "campus_lead" && detail.kind === "group" && (["coaches", "counselors", "campus_leads"].includes(detail.type) || detail.type === "couples") && detail.campusId
      ? Promise.all((campusLeadCouple ? scopedCoupleCampuses : [detail.campusId]).map((campusId) => supabase.rpc("get_campus_lead_assignment_candidates", { target_campus_id: campusId }))).then((results) => ({ data: results.flatMap((result) => result.data ?? []), error: results.find((result) => result.error)?.error ?? null }))
      : Promise.resolve({ data: [], error: null }),
    campusLeadCouple ? Promise.all(scopedCoupleCampuses.map((campusId) => (supabase as unknown as { rpc(name: "get_campus_lead_team_directory", args: { target_campus_id: string }): Promise<{ data: CampusTeamDirectoryRow[] | null; error: { message: string } | null }> }).rpc("get_campus_lead_team_directory", { target_campus_id: campusId }))).then((results) => ({ data: results.flatMap((result) => result.data ?? []), error: results.find((result) => result.error)?.error ?? null })) : Promise.resolve({ data: [], error: null }),
  ]);

  if (campusesResult.error || counselorResult.error || coachResult.error || currentResult.error || selfTeamResult.error || couplesResult.error || coupleInvitationsResult.error || campusLeadsResult.error || coupleReadinessResult.error || coupleReadinessInvitationsResult.error || campusLeadCandidatesResult.error || campusDirectoryResult.error) {
    throw new Error("People detail actions are unavailable");
  }

  const currentRow = currentResult.data as Row | Row[] | null;
  const selfTeam = selfTeamResult.data as unknown as Row | null;
  const selfTeamReadinessResult = mode === "campus_lead" && selfTeam?.id
    ? await supabase.from("groups").select(`id,name,group_type,active,campus:campuses(id,name),group_members(ended_at,member_position,profile:profiles(${readinessProfileSelection})),invitations(id,member_position,first_name,last_name,email,status)`).eq("id", selfTeam.id as string).maybeSingle()
    : { data: null, error: null };
  if (selfTeamReadinessResult.error) throw new Error("People detail actions are unavailable");
  const readySelfTeam = selfTeamReadinessResult.data as unknown as Row | null;
  const coupleReadiness = coupleReadinessResult.data as unknown as Row | null;
  const assignments = !Array.isArray(currentRow) && Array.isArray(currentRow?.case_assignments) ? currentRow.case_assignments as Row[] : [];
  const currentCoupleAssignment = assignments.find((assignment) => assignment.ended_at === null && assignment.assignment_type === "counselor");
  const currentCounselorAssignment = assignments.find((assignment) => assignment.ended_at === null && assignment.assignment_type === "counselor");
  const currentCounselorTeams = detail.kind === "group" && detail.type === "coaches" ? counselorTeamsFromSupervisionRows(Array.isArray(currentRow) ? currentRow : []) : [];

  const coupleCandidates = (couplesResult.data ?? []).map((couple) => {
    const members = (couple.group_members as unknown as Row[] | null) ?? [];
    const activeMemberNames = members.filter((member) => member.ended_at === null).map((member) => { const profile = member.profile as Row | null; return { firstName: value(profile, "first_name"), lastName: value(profile, "last_name"), email: value(profile, "email"), gender: value(profile, "gender") as "male" | "female" | null }; });
    const resolvedName = coupleDisplayName(couple.name, activeMemberNames, []);
    const counselingCase = Array.isArray(couple.counseling_cases) ? couple.counseling_cases[0] : couple.counseling_cases;
    return { ...couple, name: resolvedName, case_assignments: (counselingCase as Row | null)?.case_assignments, invitations: (coupleInvitationsResult.data ?? []).filter((invitation) => invitation.group_id === couple.id) };
  });
  const coupleCampusesForAssignment = mode === "admin" && detail.kind === "group" && ["coaches", "counselors", "campus_leads"].includes(detail.type)
    ? await getAuthorizedCoupleCampuses(coupleCandidates.map((couple) => couple.id))
    : new Map<string, { campusId: string; name: string }[]>();
  const finalEligibleCouples = mode === "campus_lead"
    ? [...new Map(((campusLeadCandidatesResult.data ?? []) as unknown as CampusLeadAssignmentCandidate[])
      .filter((candidate) => candidate.assignment_eligible)
      .map((candidate) => ({ id: candidate.couple_group_id, name: coupleDisplayName(candidate.group_name, candidate.partners ?? [], []) }))
      .map((candidate) => [candidate.id, candidate] as const)).values()]
    : detail.kind === "group" && ["coaches", "counselors", "campus_leads"].includes(detail.type)
      ? (() => {
        const candidates = eligibleUnassignedCounselorCoupleOptions(coupleCandidates);
        return candidates.filter((couple) => (coupleCampusesForAssignment.get(couple.id) ?? []).some((campus) => campus.campusId === detail.campusId));
      })()
      : eligibleCoupleOptions(coupleCandidates);

  const counselorTeams = readyTeamOptions((counselorResult.data ?? []) as unknown as Row[]);
  const coachTeams = readyTeamOptions((coachResult.data ?? []) as unknown as Row[]);
  const viewedTeamCampuses = detail.kind === "group" ? (detail.campusIds?.length ? detail.campusIds : [detail.campusId]) : [];
  const assignedCounselorIds = new Set(currentCounselorTeams.map((team) => team.id));
  const counselorTeamsForAction = detail.kind === "group" && detail.type === "coaches"
    ? counselorTeams.filter((team) => !assignedCounselorIds.has(team.id) && teamsShareCampus(viewedTeamCampuses, team.campusIds?.length ? team.campusIds : [team.campusId]))
    : counselorTeams;
  const coachTeamsForAction = detail.kind === "group" && detail.type === "counselors"
    ? coachTeams.filter((team) => teamsShareCampus(viewedTeamCampuses, team.campusIds?.length ? team.campusIds : [team.campusId]))
    : coachTeams;
  const campusLeadTargets = mode === "admin" ? readyTeamOptions((campusLeadsResult.data ?? []) as unknown as Row[]) : [];
  const selfTarget = mode === "campus_lead" && readySelfTeam && isOperationalTeamReady(rows(readySelfTeam.group_members) as Array<{ ended_at?: string | null; profile?: { status?: string | null; onboarding_completed_at?: string | null } | null }>, rows(readySelfTeam.invitations).map((invitation) => value(invitation, "status") ?? "")) ? asTeamOption(readySelfTeam) : null;
  const campusTeams = campusLeadCouple ? campusDirectoryTeams((campusDirectoryResult.data ?? []) as CampusTeamDirectoryRow[], new Map((campusesResult.data ?? []).map((campus) => [campus.id, campus.name]))) : [];
  const eligibleCounselingTeams = eligibleCoupleAssignmentTeams({ counselorTeams: campusLeadCouple ? campusTeams.filter((team) => team.type === "counselor") : counselorTeams, coachTeams: campusLeadCouple ? campusTeams.filter((team) => team.type === "coach") : coachTeams, campusLeadTargets, selfTarget: campusLeadCouple && !scopedCoupleCampuses.includes(selfTarget?.campusId ?? "") ? null : selfTarget });
  const scopedCurrentTeam = campusLeadCouple && detail.kind === "group" && detail.counselorTeamId && detail.counselorAssignment
    ? eligibleCounselingTeams.find((team) => team.id === detail.counselorTeamId) ?? { id: detail.counselorTeamId, name: detail.counselorAssignment, campus: detail.campus, campusId: detail.campusId, type: selfTeam?.id === detail.counselorTeamId ? "campus_lead" as const : "counselor" as const }
    : null;

  return {
    mode,
    selfTarget,
    campusLeadTargets,
    eligibleCouples: finalEligibleCouples,
    campuses: (campusesResult.data ?? []).map((campus) => ({ id: campus.id, name: campus.name, active: campus.active })),
    counselorTeams: counselorTeamsForAction,
    coachTeams: coachTeamsForAction,
    eligibleCounselingTeams,
    currentCounselorTeam: scopedCurrentTeam ?? (currentCounselorAssignment?.assigned_group ? asTeamOption(currentCounselorAssignment.assigned_group as Row) : null),
    currentCoachTeam: !Array.isArray(currentRow) && currentRow?.coach_group ? asTeamOption(currentRow.coach_group as Row) : null,
    currentCounselorTeams,
    currentCoupleTeam: scopedCurrentTeam ?? (currentCoupleAssignment?.assigned_group ? { ...asTeamOption(currentCoupleAssignment.assigned_group as Row), type: currentCoupleAssignment.assignment_type === "campus_lead" ? "campus_lead" : currentCoupleAssignment.assignment_type as "coach" | "counselor" } : null),
    currentCoupleAssignmentType: currentCoupleAssignment?.assignment_type === "coach" || currentCoupleAssignment?.assignment_type === "counselor" ? currentCoupleAssignment.assignment_type : null,
    coupleCampusId: detail.kind === "group" && detail.type === "couples" ? detail.campusId : null,
    coupleAssignmentReady: campusLeadCouple ? (campusLeadCandidatesResult.data ?? []).some((candidate) => candidate.couple_group_id === detail.id && candidate.assignment_eligible) || (Boolean(detail.kind === "group" && detail.counselorAssignment) && detail.kind === "group" && detail.members.length === 2 && detail.members.every((member) => member.onboardingComplete)) : detail.kind === "group" && detail.type === "couples" && Boolean(coupleReadiness) ? isAssignmentReadyCouple(rows(coupleReadiness!.group_members) as Array<{ ended_at?: string | null; profile?: { status?: string | null; onboarding_completed_at?: string | null } | null }>, (coupleReadinessInvitationsResult.data ?? []).map((invitation) => invitation.status)) : false,
  };
}
