import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import type { PeopleFilter, PeopleRecord } from "@/features/people/types";
import { currentCounselingSessionKey, type MinistryProgressionStage } from "@/lib/counseling/progression";
import type { CaseStatus } from "@/lib/counseling/domain";
import type { DashboardProgression } from "@/features/dashboard/data";
import { groupOperationalStatuses, operationalStatusLabel } from "@/features/people/detail-model";
import { isOperationalTeamReady } from "@/features/people/detail-actions-model";
import { directoryLeadNames, getDirectoryCampusLeads, getOperationalTeamDisplayNames, hasResolvedOperationalTeamName } from "@/features/people/team-display-name-queries";
import { operationalTeamDisplayName } from "@/features/people/types";
import { orderStaffMembers } from "@/features/people/team-member-order";
import { coupleCampusLabel, getAuthorizedCoupleCampuses } from "@/features/people/couple-campuses";

type DirectoryMemberRow = {
  profile_id: string;
  member_position?: number | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  photo_path: string | null;
  photo_url?: string | null;
  account_status: string;
  onboarding_completed_at: string | null;
};
type DirectoryInvitationRow = {
  invitation_id: string;
  member_position?: number | null;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  status: "pending";
};
export type TeamDirectoryRow = {
  team_id: string;
  team_type: "coach_team" | "counselor_team";
  campus_id: string;
  campus_name?: string | null;
  team_name: string;
  updated_at?: string;
  active_member_count: number;
  active_members: DirectoryMemberRow[];
  pending_invitations: DirectoryInvitationRow[];
};

type OversightRow = {
  campus_id?: string;
  campus_ids?: string[];
  campus_names?: string[];
  counseling_case_id: string | null;
  couple_group_id: string;
  couple_name: string;
  case_status: string | null;
  ministry_stage: string | null;
  other_outcome: string | null;
  assigned_teams: unknown[];
  session_progress: string;
  current_session_id: string | null;
  current_session_is_published: boolean;
  meeting_status: string | null;
  meeting_starts_at: string | null;
  homework_completion: { assigned: boolean; submitted: number; participants: number };
  assessment_completion: { assigned: number; submitted: number };
};

export type CampusOversightRow = OversightRow;

type CampusLeadRpcClient = {
  rpc(name: "get_campus_lead_team_directory", args: { target_campus_id: string }): Promise<{ data: TeamDirectoryRow[] | null; error: { message: string } | null }>;
  rpc(name: "get_campus_lead_oversight_projection_v2", args: { target_campus_id: string }): Promise<{ data: OversightRow[] | null; error: { message: string } | null }>;
};

async function getClient() {
  return await createServerSupabaseClient() as unknown as CampusLeadRpcClient;
}

async function withPhotoUrls<T extends DirectoryMemberRow>(members: T[]) {
  return Promise.all(members.map(async (member) => ({
    ...member,
    photo_url: await getProfilePhotoUrl(member.photo_path),
  })));
}

/** Derive authorized campus scope from the authenticated effective identity, never from route parameters. */
export async function getCampusLeadCampusIds() {
  const request = await getRequestIdentity();
  const identity = request?.effectiveIdentity;
  if (!identity || identity.accountStage !== "active" || !identity.roles.includes("campus_lead")) return [];
  const supabase = await createServerSupabaseClient();
  const query = supabase as unknown as { from(table: "campus_lead_assignments"): { select(columns: string): { eq(column: string, value: string): { is(column: string, value: null): Promise<{ data: { campus_id: string; campuses: { active: boolean } | null }[] | null; error: { message: string } | null }> } } } };
  const { data, error } = await query.from("campus_lead_assignments").select("campus_id,campuses!inner(active)").eq("profile_id", identity.id).is("ended_at", null);
  if (error) throw new Error("Campus oversight is unavailable");
  return [...new Set((data ?? []).filter((row) => row.campuses?.active).map((row) => row.campus_id))];
}

export async function getCurrentCampusLeadOversight(requestedCampusId?: string | null) {
  const campusIds = await getCampusLeadCampusIds();
  const selectedCampusIds = requestedCampusId ? campusIds.includes(requestedCampusId) ? [requestedCampusId] : [] : campusIds;
  if (!selectedCampusIds.length) return { campusIds, teams: [] as Awaited<ReturnType<typeof getCampusLeadTeamDirectory>>, rows: [] as OversightRow[] };
  const scopes = await Promise.all(selectedCampusIds.map(async (campusId) => {
    const [teams, rows] = await Promise.all([getCampusLeadTeamDirectory(campusId), getCampusLeadOversightProjection(campusId)]);
    // Each authorized projection is scoped to the requested campus.
    return { teams, rows: rows.map((row) => ({ ...row, campus_id: campusId })) };
  }));
  const visibleRows = [...new Map(scopes.flatMap(({ rows }) => rows).map((row) => [row.couple_group_id, row])).values()];
  const campusMap = await getAuthorizedCoupleCampuses(visibleRows.map((row) => row.couple_group_id));
  return {
    campusIds,
    teams: [...new Map(scopes.flatMap(({ teams }) => teams).map((team) => [team.team_id, team])).values()],
    rows: visibleRows.map((row) => ({ ...row, campus_ids: campusMap.get(row.couple_group_id)?.map((campus) => campus.campusId) ?? [], campus_names: campusMap.get(row.couple_group_id)?.map((campus) => campus.name) ?? [] })),
  };
}

export async function getCurrentCampusLeadTeamDirectory() {
  const campusIds = await getCampusLeadCampusIds();
  const teams = (await Promise.all(campusIds.map(getCampusLeadTeamDirectory))).flat();
  return { campusIds, teams: [...new Map(teams.map((team) => [team.team_id, team])).values()] };
}

const stageLabels: Record<string, string> = { intake: "Intake", onboarding: "Onboarding", awaiting_assignment: "Awaiting Assignment", counseling: "Counseling", completed: "Completed", referred: "Referred", closed_incomplete: "Closed — Incomplete" };

function sessionKey(row: OversightRow) {
  return currentCounselingSessionKey({
    caseStatus: row.case_status as CaseStatus | null,
    hasCounselorOfRecord: row.assigned_teams.some((assignment) => (assignment as { assignment_type?: string }).assignment_type === "counselor"),
    activeSessionId: row.current_session_id,
    publishedSessionIds: row.current_session_is_published && row.current_session_id ? new Set([row.current_session_id]) : new Set(),
  });
}

export function campusOversightProgression(rows: readonly OversightRow[], aggregate: DashboardProgression | null = null, openIntakeRequestCount?: number | null) {
  const stageOrder: MinistryProgressionStage[] = ["intake", "onboarding", "awaiting_assignment", "counseling", "completed", "referred", "closed_incomplete"];
  const stageIds = aggregate?.stages.map(({ id }) => id) ?? [...new Set([
    ...(openIntakeRequestCount === undefined ? [] : ["intake"]),
    ...rows.flatMap(({ ministry_stage }) => ministry_stage ? [ministry_stage] : []),
  ])].sort((left, right) => stageOrder.indexOf(left as MinistryProgressionStage) - stageOrder.indexOf(right as MinistryProgressionStage));
  const stages = stageIds.map((id) => {
    const aggregateStage = aggregate?.stages.find((stage) => stage.id === id);
    const isIntakeRequestCount = id === "intake";
    return {
      id,
      label: aggregateStage?.label ?? stageLabels[id] ?? "Other",
      valueLabel: aggregateStage?.valueLabel ?? "Couples",
      count: isIntakeRequestCount ? openIntakeRequestCount === undefined ? aggregateStage?.count ?? 0 : openIntakeRequestCount : new Set(rows.filter((row) => row.ministry_stage === id).map(({ couple_group_id }) => couple_group_id)).size,
      href: isIntakeRequestCount ? "/intake-requests?view=open" : `/people?filter=couples&campusStage=${encodeURIComponent(id)}`,
    };
  });
  const couplesBySession = new Map<string, Set<string>>();
  const titleBySession = new Map<string, string>();
  rows.filter((row) => row.ministry_stage === "counseling").forEach((row) => {
    const key = sessionKey(row);
    if (!key) return;
    const coupleIds = couplesBySession.get(key) ?? new Set<string>();
    coupleIds.add(row.couple_group_id);
    couplesBySession.set(key, coupleIds);
    titleBySession.set(key, key === "initial" ? "Initial Meeting" : row.session_progress);
  });
  const countsBySession = new Map([...couplesBySession].map(([id, coupleIds]) => [id, coupleIds.size]));
  const sessions = aggregate?.sessions.map((session) => ({
    ...session,
    count: countsBySession.get(session.id) ?? 0,
    href: `/people?filter=couples&campusSession=${encodeURIComponent(session.id)}`,
  })) ?? [...countsBySession].map(([id, count]) => ({
    id,
    number: id === "initial" ? null : Number(titleBySession.get(id)?.match(/^Session (\d+)/)?.[1] ?? 0),
    title: titleBySession.get(id) ?? id,
    count,
    href: `/people?filter=couples&campusSession=${encodeURIComponent(id)}`,
  }));
  return { stages, sessions, intakeReferralCount: aggregate?.intakeReferralCount ?? null, unclassifiedCount: aggregate?.unclassifiedCount ?? 0 };
}

function directoryTeamName(team: TeamDirectoryRow) {
  return operationalTeamDisplayName({ group_type: team.team_type, name: team.team_name,
      group_members: team.active_members.map((member) => ({ ended_at: null, member_position: member.member_position, profile: { id: member.profile_id, first_name: member.first_name, last_name: member.last_name, email: member.email } })),
      invitations: team.pending_invitations }) ?? team.team_name;
}

export async function getCampusDirectoryAssignments(teams: readonly TeamDirectoryRow[], assignedTeamIds: readonly string[] = []) {
  const names = new Map(teams.flatMap((team) => {
    const name = directoryTeamName(team);
    return hasResolvedOperationalTeamName(name) ? [[team.team_id, name] as const] : [];
  }));
  const staff = new Map<string, string>();
  if (!teams.length) return { names, staff };
  const client = await createServerSupabaseClient();
  const counselors = teams.filter((team) => team.team_type === "counselor_team").map((team) => team.team_id);
  const [leads, supervision] = await Promise.all([
    getDirectoryCampusLeads(teams.map((team) => team.campus_id)),
    counselors.length ? client.from("supervision_assignments").select("coach_group_id,counselor_group_id")
      .in("counselor_group_id", counselors).is("ended_at", null) : { data: [], error: null },
  ]);
  if (supervision.error) throw new Error("Supervision assignments are unavailable");
  for (const campus of leads.values()) for (const [id, name] of campus) names.set(id, name);
  for (const team of teams) {
    if (team.team_type !== "coach_team") continue;
    const name = directoryLeadNames(leads, [team.campus_id]);
    if (name) staff.set(team.team_id, name);
  }
  for (const assignment of supervision.data ?? []) {
    const coach = names.get(assignment.coach_group_id);
    if (coach) staff.set(assignment.counselor_group_id, coach);
  }
  const assignedNames = await getOperationalTeamDisplayNames(client, assignedTeamIds);
  for (const [id, name] of assignedNames ?? []) if (hasResolvedOperationalTeamName(name)) names.set(id, name);
  return { names, staff };
}

export function campusOversightPeopleRecords(rows: readonly OversightRow[], filter: PeopleFilter, search: string, stage?: string, session?: string, caseStatus?: string, campusNames: ReadonlyMap<string, string> = new Map(), assignmentNames: ReadonlyMap<string, string> = new Map()): PeopleRecord[] {
  const query = search.trim().toLowerCase();
  return rows.filter((row) => (!stage || row.ministry_stage === stage) && (!session || row.ministry_stage === "counseling" && sessionKey(row) === session) && (!caseStatus || (caseStatus === "unassigned" ? !row.assigned_teams.some((assignment) => (assignment as { assignment_type?: string }).assignment_type === "counselor") : row.case_status === caseStatus)))
    .map((row): PeopleRecord => {
      const assignment = row.assigned_teams.find((item) => (item as { assignment_type?: string }).assignment_type === "counselor") as
        { team_id?: string; members?: { member_position?: number | null }[] } | undefined;
      const assignedTo = assignmentNames.get(assignment?.team_id ?? "") ?? (assignment?.members?.length
        ? operationalTeamDisplayName({ group_type: "campus_lead_team", group_members: assignment.members.map((profile) => ({ ended_at: null, member_position: profile.member_position, profile })) })
        : null);
      const stageLabel = row.ministry_stage ? stageLabels[row.ministry_stage] ?? row.ministry_stage : "Unclassified";
      return { id: row.couple_group_id, name: row.couple_name, type: "couples", roles: ["Couple"], campus: row.campus_names?.length ? coupleCampusLabel(row.campus_names.map((name, index) => ({ name, campusId: row.campus_ids?.[index] ?? "" }))) : row.campus_id ? campusNames.get(row.campus_id) ?? null : null, campusId: row.campus_id ?? null, campusIds: row.campus_ids ?? (row.campus_id ? [row.campus_id] : []), status: row.case_status, assignedTo, updatedAt: "", searchText: `${row.couple_name} ${assignedTo ?? ""} ${row.case_status ?? ""} ${stageLabel} ${row.session_progress}`, active: true, unassigned: !row.assigned_teams.some((assignment) => (assignment as { assignment_type?: string }).assignment_type === "counselor"), caseStatus: row.case_status as PeopleRecord["caseStatus"], dashboardStage: row.ministry_stage as PeopleRecord["dashboardStage"], currentSessionId: row.current_session_id, campusOversight: { ministryStage: row.ministry_stage ?? "unclassified", sessionProgress: row.session_progress, outcome: row.other_outcome, meetingStatus: row.meeting_status, meetingStartsAt: row.meeting_starts_at, homework: row.homework_completion, assessment: row.assessment_completion } };
    }).filter((record) => (filter !== "coaches" && filter !== "counselors") && (!query || record.searchText.toLowerCase().includes(query)))
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function campusTeamPeopleRecords(teams: readonly TeamDirectoryRow[], filter: "coaches" | "counselors", search: string, eligibleTeamIds?: ReadonlySet<string>, campusNames: ReadonlyMap<string, string> = new Map(), assignmentNames: ReadonlyMap<string, string> = new Map()): PeopleRecord[] {
  const query = search.trim().toLowerCase();
  const teamType = filter === "coaches" ? "coach_team" : "counselor_team";
  return teams.filter((team) => team.team_type === teamType && (!eligibleTeamIds || eligibleTeamIds.has(team.team_id))).map((team): PeopleRecord => {
    const people = [
      ...team.active_members.map(({ profile_id, first_name, last_name, email, phone, photo_path, account_status }) => ({ id: profile_id, first_name, last_name, email, phone, photo_path, account_status })),
      ...team.pending_invitations.map(({ first_name, last_name, email }) => ({ first_name, last_name, email })),
    ];
    const name = directoryTeamName(team);
    const searchText = `${name} ${team.team_name} ${people.map((person) => person.email).join(" ")}`;
    const campusStaffMembers = orderStaffMembers([
      ...team.active_members.map((member) => ({ id: member.profile_id, member_position: member.member_position, name: [member.first_name, member.last_name].filter(Boolean).join(" "), email: member.email, phone: member.phone, photoUrl: (member as DirectoryMemberRow & { photo_url?: string | null }).photo_url ?? null, accountStatus: `${member.account_status}; onboarding ${member.onboarding_completed_at ? "complete" : "incomplete"}` })),
      ...team.pending_invitations.map((invitation) => ({ id: invitation.invitation_id, member_position: invitation.member_position, name: [invitation.first_name, invitation.last_name].filter(Boolean).join(" "), email: invitation.email, phone: invitation.phone ?? null, photoUrl: null, accountStatus: "invitation pending" })),
    ]);
    const readinessMembers = team.active_members.map((member) => ({ ended_at: null, profile: { status: member.account_status, onboarding_completed_at: member.onboarding_completed_at, first_name: member.first_name, last_name: member.last_name, email: member.email, phone: member.phone, photo_path: member.photo_path, campus_id: team.campus_id } }));
    const operationalStatuses = groupOperationalStatuses({ type: filter, members: [...readinessMembers.map(({ profile }) => ({ accountStatus: profile.status === "active" || profile.status === "onboarding" ? "Active" as const : profile.status === "invited" ? "Invitation Sent" as const : profile.status === "deactivated" ? "Deactivated" as const : "Setup Incomplete" as const, pending: false })), ...team.pending_invitations.map(() => ({ accountStatus: "Invited", pending: true }))] as Parameters<typeof groupOperationalStatuses>[0]["members"], activeAssignmentCount: 0, hasCounselorAssignment: true, supervisionCount: 1 });
    const ready = isOperationalTeamReady(readinessMembers, team.pending_invitations.map(({ status }) => status));
    return { id: team.team_id, name, type: filter, roles: [filter === "coaches" ? "Coach" : "Counselor"], campus: campusNames.get(team.campus_id) ?? null, campusId: team.campus_id, status: ready ? operationalStatusLabel([]) : operationalStatusLabel(operationalStatuses), assignedTo: assignmentNames.get(team.team_id) ?? null, updatedAt: team.updated_at ?? "", searchText, campusStaffMembers };
  }).filter((record) => !query || record.searchText.toLowerCase().includes(query)).sort((left, right) => left.name.localeCompare(right.name));
}

/** Database authorization validates active Campus Lead scope; this argument is only a requested scope. */
export async function getCampusLeadTeamDirectory(campusId: string) {
  const supabase = await createServerSupabaseClient();
  const client = supabase as unknown as { rpc(name: string, args: { target_campus_id: string }): Promise<{ data: { team_id: string; updated_at?: string; team_type?: string; campus_id?: string; team_name?: string; active_member_count?: number; active_members?: DirectoryMemberRow[]; pending_invitations?: DirectoryInvitationRow[] }[] | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("get_campus_lead_team_directory", { target_campus_id: campusId });
  if (error) throw new Error("Campus staff directory is unavailable");
  const { data: updatedRows, error: updatedError } = await client.rpc("get_campus_lead_team_updated_at", { target_campus_id: campusId });
  if (updatedError) throw new Error("Campus staff directory is unavailable");
  const { data: campus, error: campusError } = await supabase.from("campuses").select("name").eq("id", campusId).maybeSingle();
  if (campusError) throw new Error("Campus staff directory is unavailable");
  const updatedAtByTeam = new Map((updatedRows ?? []).map((row) => [row.team_id, row.updated_at ?? ""]));
  return Promise.all((data ?? []).map(async (rawTeam) => {
    const team = rawTeam as TeamDirectoryRow;
    return ({
    ...team,
    campus_name: campus?.name ?? null,
    updated_at: updatedAtByTeam.get(team.team_id) ?? "",
    active_members: await withPhotoUrls(team.active_members ?? []),
    pending_invitations: team.pending_invitations ?? [],
    });
  }));
}

/** Read-only campus projection; never returns notes, answers, assessment results, or session materials. */
export async function getCampusLeadOversightProjection(campusId: string) {
  const supabase = await getClient();
  const { data, error } = await supabase.rpc("get_campus_lead_oversight_projection_v2", { target_campus_id: campusId });
  if (error) throw new Error("Campus oversight is unavailable");
  return data ?? [];
}
