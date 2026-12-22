import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { canReadAdminDashboard } from "@/features/dashboard/data";
import { orderCouplePartners } from "./partner-order";
import { intakeGenderForInvitation } from "./intake-gender";

import { coupleDisplayName, groupedRoleNames, intakeCoupleDisplayName, matchesCoupleListStatus, matchesPeopleFilter, operationalTeamDisplayName, type CoupleListStatus, type DashboardCoupleFilter, type DashboardCoupleStage, type PeopleFilter, type PeopleRecord, type PeopleRecordType } from "./types";
import { directoryLeadNames, getDirectoryCampusLeads, getOperationalTeamDisplayNames, hasResolvedOperationalTeamName } from "./team-display-name-queries";
import { peopleGroupSelection, peopleProfileSelection } from "./selections";
import { groupOperationalStatuses, operationalStatusLabel } from "./detail-model";
import { counselingStatusLabel, type CaseStatus } from "@/lib/counseling/domain";
import { coupleOnboardingStatus, coupleProgressionStage } from "@/lib/counseling/progression";
import { activeTeamAssignmentCounts, assignedCoupleAssignmentType } from "./team-assignment";
import { coupleCampusLabel, getAuthorizedCoupleCampuses } from "./couple-campuses";

type QueryResult = { records: PeopleRecord[]; error?: "unauthorized" | "unavailable" };
type GroupRow = Record<string, unknown>;
type ProfileRow = Record<string, unknown>;
type GroupPeopleRecord = PeopleRecord & {
  campusId: string | null;
  active: boolean;
  unassigned: boolean;
  caseStatus: CaseStatus | null;
  orderedPartnerProfiles: { id: string; firstName: string | null; lastName: string | null; gender: "male" | "female" | null; photoPath: string | null }[];
  dashboardStage: DashboardCoupleStage | null;
  currentSessionId: string | null;
};

function value(row: Record<string, unknown>, key: string) {
  return typeof row[key] === "string" ? row[key] : null;
}

function rows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function assignedTeamName(id: string, refreshedNames: Map<string, string> | null, visibleNames: ReadonlyMap<string, string>) {
  const refreshed = refreshedNames?.get(id);
  return hasResolvedOperationalTeamName(refreshed) ? refreshed : visibleNames.get(id) ?? null;
}

const caseStatusLabels: Record<string, string> = {
  requested: "Requested", assessment: "Assessment", interviewed: "Interviewed", matched: "Matched",
  active: "In Progress", pending_final: "Final Review", finished: "Completed", referred: "Referred", inactive: "Closed — Incomplete",
};

function publicPeopleGroup(record: GroupPeopleRecord): PeopleRecord {
  return {
    id: record.id,
    name: record.name,
    type: record.type,
    roles: record.roles,
    campus: record.campus,
    campusId: record.campusId,
    campusIds: record.campusIds,
    status: record.status,
    assignedTo: record.assignedTo,
    updatedAt: record.updatedAt,
    searchText: record.searchText,
  };
}

export async function getPeopleRecords(filter: PeopleFilter, search: string, coupleListStatus?: CoupleListStatus | null, dashboardFilter?: DashboardCoupleFilter, campusId?: string | null): Promise<QueryResult> {
  const supabase = await createServerSupabaseClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { records: [], error: "unauthorized" };
  const profileId = claims.claims.sub;
  if (coupleListStatus || dashboardFilter) {
    if (typeof profileId !== "string") return { records: [], error: "unauthorized" };
    const [{ data: roleRows, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
      supabase.from("profile_roles").select("role").eq("profile_id", profileId),
      supabase.from("profiles").select("status").eq("id", profileId).maybeSingle(),
    ]);
    if (roleError || profileError) return { records: [], error: "unavailable" };
    if (profile?.status !== "active" || !canReadAdminDashboard(roleRows?.map(({ role }) => role) ?? [])) return { records: [], error: "unauthorized" };
  }

  const [groupsResult, profilesResult, teamAssignmentsResult, supervisionResult, counselingCasesResult] = await Promise.all([
    supabase.from("groups").select(peopleGroupSelection).in("group_type", ["couple", "coach_team", "counselor_team", "campus_lead_team" as "couple"]),
    supabase.from("profiles").select(peopleProfileSelection),
    supabase.from("case_assignments").select("assigned_group_id,assignment_type,ended_at").in("assignment_type", ["coach", "counselor"]).is("ended_at", null),
    supabase.from("supervision_assignments").select("coach_group_id,counselor_group_id").is("ended_at", null),
    supabase.from("counseling_cases").select("id,couple_group_id,status,case_assignments(ended_at,assignment_type,assigned_group:groups!case_assignments_assigned_group_id_fkey(id,name,group_type))"),
  ]);
  if (groupsResult.error || profilesResult.error || teamAssignmentsResult.error || supervisionResult.error || counselingCasesResult.error) return { records: [], error: "unavailable" };

  const assignedCoupleCounts = activeTeamAssignmentCounts(teamAssignmentsResult.data ?? []);
  const supervisingCoachByCounselor = new Map<string, string>();
  const supervisedCounselorCounts = new Map<string, number>();
  (supervisionResult.data ?? []).forEach((assignment) => { if (assignment.coach_group_id && assignment.counselor_group_id) { supervisingCoachByCounselor.set(assignment.counselor_group_id, assignment.coach_group_id); supervisedCounselorCounts.set(assignment.coach_group_id, (supervisedCounselorCounts.get(assignment.coach_group_id) ?? 0) + 1); } });
  const caseRows = counselingCasesResult.data as unknown as GroupRow[];
  const casesByCouple = new Map(caseRows.map((counselingCase) => [value(counselingCase, "couple_group_id")!, counselingCase]));
  const teamNamesById = new Map((groupsResult.data ?? []).flatMap((row) => {
    const group = row as unknown as GroupRow;
    const id = value(group, "id");
    const name = operationalTeamDisplayName(group);
    return id && hasResolvedOperationalTeamName(name) ? [[id, name] as const] : [];
  }));
  const assignedTeamIds = caseRows.flatMap((counselingCase) => rows(counselingCase.case_assignments)
    .filter((assignment) => assignment.ended_at === null && value(assignment, "assignment_type") === "counselor")
    .map((assignment) => value((assignment.assigned_group as GroupRow | null) ?? {}, "id"))
    .filter((id): id is string => Boolean(id)));
  const assignedTeamNames = await getOperationalTeamDisplayNames(supabase, assignedTeamIds);
  const currentSessionByCase = new Map<string, string>();
  let sessionQueryFailed = false;
  if (dashboardFilter?.session) {
    const caseIds = caseRows.map((row) => value(row, "id")).filter((id): id is string => Boolean(id));
    if (dashboardFilter.session === "initial") {
      if (caseIds.length) {
        const { data: activeSessions, error } = await supabase.from("case_sessions").select("counseling_case_id,session_id").eq("status", "active").in("counseling_case_id", caseIds);
        if (error) sessionQueryFailed = true;
        (activeSessions ?? []).forEach((row) => currentSessionByCase.set(row.counseling_case_id, row.session_id));
      }
    } else if (/^[0-9a-f-]{36}$/i.test(dashboardFilter.session)) {
      const { data: publishedSession, error: publishedError } = await supabase.from("sessions").select("id").eq("id", dashboardFilter.session).eq("status", "published").maybeSingle();
      if (publishedError) sessionQueryFailed = true;
      if (publishedSession && caseIds.length) {
        const { data: activeSessions, error } = await supabase.from("case_sessions").select("counseling_case_id,session_id").eq("status", "active").eq("session_id", dashboardFilter.session).in("counseling_case_id", caseIds);
        if (error) sessionQueryFailed = true;
        (activeSessions ?? []).forEach((row) => currentSessionByCase.set(row.counseling_case_id, row.session_id));
      }
    }
  }
  if (sessionQueryFailed) return { records: [], error: "unavailable" };

  const coupleCampuses = await getAuthorizedCoupleCampuses((groupsResult.data ?? []).filter((group) => group.group_type === "couple").map((group) => group.id));

  const leads = await getDirectoryCampusLeads((groupsResult.data ?? []).flatMap((group) =>
    group.group_type === "coach_team" && group.active && group.campus_id ? [group.campus_id] : []));
  const groupedMemberIds = new Set<string>();
  const groups: GroupPeopleRecord[] = (groupsResult.data as unknown as GroupRow[]).map((group) => {
    const members = rows(group.group_members).filter((member) => member.ended_at === null).map((member) => member.profile as Record<string, unknown>).filter(Boolean);
    const allInvitations = rows(group.invitations);
    const invitations = allInvitations.filter((invitation) => invitation.status === "pending");
    members.forEach((member) => { const id = value(member, "id"); if (id) groupedMemberIds.add(id); });
    const groupType = value(group, "group_type") as "couple" | "coach_team" | "counselor_team" | "campus_lead_team";
    const counselingCase = casesByCouple.get(value(group, "id")!) ?? rows(group.counseling_cases)[0];
    const activeAssignments = rows(counselingCase?.case_assignments).filter((assignment) => assignment.ended_at === null);
    const counselorAssignment = activeAssignments.find((assignment) => value(assignment, "assignment_type") === "counselor");
    const campus = group.campus as Record<string, unknown> | null;
    const type = groupType === "coach_team" ? "coaches" : groupType === "counselor_team" ? "counselors" : groupType === "campus_lead_team" ? "campus_leads" : "couples";
    const caseStatus = type === "couples" ? value(counselingCase ?? {}, "status") as CaseStatus | null : null;
    const onboarding = coupleOnboardingStatus(
      members.map((member) => value(member, "onboarding_completed_at") !== null),
      allInvitations.filter((invitation) => value(invitation, "intended_role") === "couple" && ["pending", "accepted"].includes(value(invitation, "status") ?? "")).length,
    );
    const dashboardStage = type === "couples" ? coupleProgressionStage({ caseStatus, hasCounselorOfRecord: Boolean(counselorAssignment), onboarding }) : null;
    const counselorTeam = counselorAssignment?.assigned_group as GroupRow | null;
    const caseId = value(counselingCase ?? {}, "id");
    const assignedCoupleType = assignedCoupleAssignmentType(type);
    const intake = group.intake_requests as GroupRow | null;
    const intakePeople = rows(intake?.intake_request_people);
    const intakeGenderPeople = intakePeople.map((person) => ({ email: value(person, "email"), gender: value(person, "gender") }));
    const intakeName = intakeCoupleDisplayName(intakePeople.map((person) => ({ firstName: value(person, "first_name"), lastName: value(person, "last_name"), position: value(person, "person_position"), gender: value(person, "gender") as "male" | "female" | null })));
    const orderedPartnerProfiles = orderCouplePartners(members.map((member) => ({
      id: value(member, "id")!,
      firstName: value(member, "first_name"),
      lastName: value(member, "last_name"),
      gender: value(member, "gender") as "male" | "female" | null,
      photoPath: value(member, "photo_path"),
    })));
    const name = type === "couples"
      ? coupleDisplayName(value(group, "name"), members.map((member) => ({ firstName: value(member, "first_name"), lastName: value(member, "last_name"), email: value(member, "email"), gender: value(member, "gender") as "male" | "female" | null })), invitations.map((invitation) => ({ firstName: value(invitation, "first_name"), lastName: value(invitation, "last_name"), email: value(invitation, "email"), gender: intakeGenderForInvitation(value(invitation, "email"), intakeGenderPeople) })), intakeName)
      : operationalTeamDisplayName(group) ?? value(group, "name")!;
    const statuses = groupOperationalStatuses({
      type,
      members: [...members.map((member) => ({ accountStatus: value(member, "status") === "active" ? "Active" as const : "Invitation Sent" as const })), ...invitations.map(() => ({ accountStatus: "Invitation Sent" as const, pending: true }))],
      activeAssignmentCount: assignedCoupleType ? assignedCoupleCounts.get(value(group, "id")!)?.[assignedCoupleType] ?? 0 : 0,
      hasCounselorAssignment: activeAssignments.some((assignment) => value(assignment, "assignment_type") === "counselor"),
      supervisionCount: type === "coaches" ? supervisedCounselorCounts.get(value(group, "id")!) ?? 0 : type === "counselors" && supervisingCoachByCounselor.has(value(group, "id")!) ? 1 : 0,
    });
    const affiliations = type === "couples" ? coupleCampuses.get(value(group, "id")!) ?? [] : [];
    return {
      id: value(group, "id")!, name, type, campusId: value(group, "campus_id"),
      campusIds: type === "couples" ? affiliations.map((affiliation) => affiliation.campusId) : undefined,
      roles: groupedRoleNames(members, invitations), campus: type === "couples" ? coupleCampusLabel(affiliations) || (campus ? value(campus, "name") : null) : campus ? value(campus, "name") : null,
      status: type === "couples" ? counselingStatusLabel(counselingCase ? value(counselingCase, "status") as PeopleRecord["status"] : null, Boolean(counselorAssignment), statuses[0]?.label !== "Partner Setup Incomplete" && statuses[0]?.label !== "Invitations Pending" && statuses[0]?.label !== "Waiting on Second Member") : operationalStatusLabel(statuses),
      caseStatus: type === "couples" ? value(counselingCase ?? {}, "status") as CaseStatus | null : null,
      unassigned: type === "couples" && !counselorAssignment,
      dashboardStage,
      currentSessionId: caseId ? currentSessionByCase.get(caseId) ?? null : null,
      active: group.active === true,
      orderedPartnerProfiles,
      assignedTo: type === "couples" ? assignedTeamName(counselorTeam ? value(counselorTeam, "id") ?? "" : "", assignedTeamNames, teamNamesById)
        : type === "coaches" && group.active ? directoryLeadNames(leads, [value(group, "campus_id") ?? ""])
        : type === "counselors" ? teamNamesById.get(supervisingCoachByCounselor.get(value(group, "id")!) ?? "") ?? null : null,
      updatedAt: value(group, "updated_at")!, searchText: [name, value(group, "name"), intakeName, ...members.flatMap((member) => [value(member, "first_name"), value(member, "last_name"), value(member, "email")])].filter(Boolean).join(" ").toLowerCase(),
    };
  });
  const profiles = (profilesResult.data as unknown as ProfileRow[]).filter((profile) => !groupedMemberIds.has(value(profile, "id")!)).map((profile) => {
    const roles = rows(profile.profile_roles).map((role) => value(role, "role")).filter((role): role is string => Boolean(role));
    const type: PeopleRecordType = roles.includes("admin") || roles.includes("super_admin") ? "admins" : roles.includes("campus_lead") ? "campus_leads" : "authors";
    const campus = profile.campus as Record<string, unknown> | null;
    const name = [value(profile, "first_name"), value(profile, "last_name")].filter(Boolean).join(" ") || value(profile, "email")!;
    return { id: value(profile, "id")!, name, type, roles, campus: campus ? value(campus, "name") : null, campusId: value(profile, "campus_id"), status: null, assignedTo: null, updatedAt: value(profile, "updated_at")!, searchText: [name, value(profile, "email"), campus ? value(campus, "name") : null].filter(Boolean).join(" ").toLowerCase(), inactive: value(profile, "status") === "deactivated" } satisfies PeopleRecord;
  }).filter((profile) => profile.roles.includes("admin") || profile.roles.includes("super_admin") || profile.roles.includes("author"));
  const normalizedSearch = search.trim().toLowerCase();
  if (!coupleListStatus && !dashboardFilter) {
    const visibleGroups = groups.map(publicPeopleGroup);
    const records: PeopleRecord[] = ([...visibleGroups, ...profiles] as PeopleRecord[])
      .filter((record) => matchesPeopleFilter(record, filter) && (!campusId || (record.campusIds ?? [record.campusId]).includes(campusId)) && (!normalizedSearch || record.searchText.includes(normalizedSearch)));
    return { records: records.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  const coupleRecords = groups.filter((record) => {
    if (record.type !== "couples" || !matchesPeopleFilter(record, "couples") || (campusId && !(record.campusIds ?? [record.campusId]).includes(campusId)) || (normalizedSearch && !record.searchText.includes(normalizedSearch))) return false;
    if (dashboardFilter && record.active !== true) return false;
    if (coupleListStatus && !matchesCoupleListStatus(record, coupleListStatus)) return false;
    if (dashboardFilter?.stage) return record.dashboardStage === dashboardFilter.stage;
    if (dashboardFilter?.session === "initial") return record.dashboardStage === "counseling" && record.currentSessionId === null;
    if (dashboardFilter?.session) return record.dashboardStage === "counseling" && record.currentSessionId === dashboardFilter.session;
    return Boolean(coupleListStatus);
  });
  return { records: await Promise.all(coupleRecords.map(async (record) => {
    const { orderedPartnerProfiles, ...publicRecord } = record;
    const status = record.unassigned
      ? record.caseStatus ? `Unassigned · ${caseStatusLabels[record.caseStatus] ?? record.caseStatus}` : "Unassigned · No Case"
      : record.caseStatus ? caseStatusLabels[record.caseStatus] ?? record.caseStatus : "No Case";
    return {
      ...publicRecord,
      status,
      couplePartners: await Promise.all(orderedPartnerProfiles.map(async (partner) => ({
        id: partner.id,
        name: [partner.firstName, partner.lastName].filter(Boolean).join(" ") || "Partner",
        photoUrl: await getProfilePhotoUrl(partner.photoPath),
      }))),
    };
  })).then((couples) => couples.sort((a, b) => a.name.localeCompare(b.name))) };
}
