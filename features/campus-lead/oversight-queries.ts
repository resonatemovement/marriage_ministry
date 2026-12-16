import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import type { PeopleFilter, PeopleRecord } from "@/features/people/types";
import { currentCounselingSessionKey, type MinistryProgressionStage } from "@/lib/counseling/progression";
import type { CaseStatus } from "@/lib/counseling/domain";
import type { DashboardProgression } from "@/features/dashboard/data";

type DirectoryMemberRow = {
  profile_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  photo_path: string | null;
  account_status: string;
  onboarding_completed_at: string | null;
};
type DirectoryInvitationRow = {
  invitation_id: string;
  first_name: string;
  last_name: string;
  email: string;
  status: "pending";
};
export type TeamDirectoryRow = {
  team_id: string;
  team_type: "coach_team" | "counselor_team";
  campus_id: string;
  team_name: string;
  active_member_count: number;
  active_members: DirectoryMemberRow[];
  pending_invitations: DirectoryInvitationRow[];
};

type OversightRow = {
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

export async function getCurrentCampusLeadOversight() {
  const campusIds = await getCampusLeadCampusIds();
  if (!campusIds.length) return { campusIds, teams: [] as Awaited<ReturnType<typeof getCampusLeadTeamDirectory>>, rows: [] as OversightRow[] };
  const scopes = await Promise.all(campusIds.map(async (campusId) => {
    const [teams, rows] = await Promise.all([getCampusLeadTeamDirectory(campusId), getCampusLeadOversightProjection(campusId)]);
    return { teams, rows };
  }));
  return {
    campusIds,
    teams: [...new Map(scopes.flatMap(({ teams }) => teams).map((team) => [team.team_id, team])).values()],
    rows: [...new Map(scopes.flatMap(({ rows }) => rows).map((row) => [row.couple_group_id, row])).values()],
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

export function campusOversightProgression(rows: readonly OversightRow[], aggregate: DashboardProgression | null = null) {
  const stageOrder: MinistryProgressionStage[] = ["intake", "onboarding", "awaiting_assignment", "counseling", "completed", "referred", "closed_incomplete"];
  const stageIds = aggregate?.stages.map(({ id }) => id) ?? [...new Set(rows.flatMap(({ ministry_stage }) => ministry_stage ? [ministry_stage] : []))].sort((left, right) => stageOrder.indexOf(left as MinistryProgressionStage) - stageOrder.indexOf(right as MinistryProgressionStage));
  const stages = stageIds.map((id) => {
    const aggregateStage = aggregate?.stages.find((stage) => stage.id === id);
    const isIntakeRequestCount = id === "intake";
    return {
      id,
      label: aggregateStage?.label ?? stageLabels[id] ?? "Other",
      valueLabel: aggregateStage?.valueLabel ?? "Couples",
      count: isIntakeRequestCount ? aggregateStage?.count ?? 0 : new Set(rows.filter((row) => row.ministry_stage === id).map(({ couple_group_id }) => couple_group_id)).size,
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

export function campusOversightPeopleRecords(rows: readonly OversightRow[], filter: PeopleFilter, search: string, stage?: string, session?: string): PeopleRecord[] {
  const query = search.trim().toLowerCase();
  return rows.filter((row) => (!stage || row.ministry_stage === stage) && (!session || row.ministry_stage === "counseling" && sessionKey(row) === session))
    .map((row): PeopleRecord => {
      const assignments = Array.isArray(row.assigned_teams) ? row.assigned_teams as { team_name?: unknown; assignment_type?: unknown }[] : [];
      const assignedTo = assignments.map(({ team_name }) => typeof team_name === "string" ? team_name : null).filter((name): name is string => Boolean(name)).join(", ") || null;
      const stageLabel = row.ministry_stage ? stageLabels[row.ministry_stage] ?? row.ministry_stage : "Unclassified";
      return { id: row.couple_group_id, name: row.couple_name, type: "couples", roles: ["Couple"], campus: null, status: row.case_status, assignedTo, updatedAt: "", searchText: `${row.couple_name} ${assignedTo ?? ""} ${row.case_status ?? ""} ${stageLabel} ${row.session_progress}`, active: true, caseStatus: row.case_status as PeopleRecord["caseStatus"], dashboardStage: row.ministry_stage as PeopleRecord["dashboardStage"], currentSessionId: row.current_session_id, campusOversight: { ministryStage: row.ministry_stage ?? "unclassified", sessionProgress: row.session_progress, outcome: row.other_outcome, meetingStatus: row.meeting_status, meetingStartsAt: row.meeting_starts_at, homework: row.homework_completion, assessment: row.assessment_completion } };
    }).filter((record) => (filter !== "coaches" && filter !== "counselors") && (!query || record.searchText.toLowerCase().includes(query)))
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function campusTeamPeopleRecords(teams: readonly TeamDirectoryRow[], filter: "coaches" | "counselors", search: string, eligibleTeamIds?: ReadonlySet<string>): PeopleRecord[] {
  const query = search.trim().toLowerCase();
  const teamType = filter === "coaches" ? "coach_team" : "counselor_team";
  return teams.filter((team) => team.team_type === teamType && (!eligibleTeamIds || eligibleTeamIds.has(team.team_id))).map((team): PeopleRecord => {
    const people = [
      ...team.active_members.map(({ profile_id, first_name, last_name, email, phone, photo_path, account_status }) => ({ id: profile_id, first_name, last_name, email, phone, photo_path, account_status })),
      ...team.pending_invitations.map(({ first_name, last_name, email }) => ({ first_name, last_name, email })),
    ];
    const seen = new Set<string>();
    const names = people.flatMap(({ first_name, last_name, email }) => {
      const name = [first_name, last_name].filter(Boolean).join(" ").trim();
      if (!name) return [];
      const key = email?.toLowerCase() || name.toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [name];
    }).slice(0, 2);
    const name = names.length === 2 ? names.join(" & ") : names.length === 1 ? `${names[0]} & Pending Member` : `Pending ${filter === "coaches" ? "Coach" : "Counselor"} Invitation`;
    const searchText = `${name} ${team.team_name} ${people.map((person) => person.email).join(" ")}`;
    const campusStaffMembers = [
      ...team.active_members.map((member) => ({ id: member.profile_id, name: [member.first_name, member.last_name].filter(Boolean).join(" "), email: member.email, phone: member.phone, photoUrl: (member as DirectoryMemberRow & { photo_url?: string | null }).photo_url ?? null, accountStatus: `${member.account_status}; onboarding ${member.onboarding_completed_at ? "complete" : "incomplete"}` })),
      ...team.pending_invitations.map((invitation) => ({ id: invitation.invitation_id, name: [invitation.first_name, invitation.last_name].filter(Boolean).join(" "), email: invitation.email, phone: null, photoUrl: null, accountStatus: "invitation pending" })),
    ];
    return { id: team.team_id, name, type: filter, roles: [filter === "coaches" ? "Coach" : "Counselor"], campus: team.campus_id, status: team.active_member_count ? "Active" : "Pending invitation", assignedTo: null, updatedAt: "", searchText, campusStaffMembers };
  }).filter((record) => !query || record.searchText.toLowerCase().includes(query)).sort((left, right) => left.name.localeCompare(right.name));
}

/** Database authorization validates active Campus Lead scope; this argument is only a requested scope. */
export async function getCampusLeadTeamDirectory(campusId: string) {
  const supabase = await getClient();
  const { data, error } = await supabase.rpc("get_campus_lead_team_directory", { target_campus_id: campusId });
  if (error) throw new Error("Campus staff directory is unavailable");
  return Promise.all((data ?? []).map(async (team) => ({
    ...team,
    active_members: await withPhotoUrls(team.active_members ?? []),
    pending_invitations: team.pending_invitations ?? [],
  })));
}

/** Read-only campus projection; never returns notes, answers, assessment results, or session materials. */
export async function getCampusLeadOversightProjection(campusId: string) {
  const supabase = await getClient();
  const { data, error } = await supabase.rpc("get_campus_lead_oversight_projection_v2", { target_campus_id: campusId });
  if (error) throw new Error("Campus oversight is unavailable");
  return data ?? [];
}
