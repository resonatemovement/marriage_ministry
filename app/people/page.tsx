import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { PeoplePage } from "@/features/people/people-page";
import { getPeopleRecords } from "@/features/people/queries";
import { normalizeCoupleListStatus, normalizePeopleFilter } from "@/features/people/types";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { getCampusList } from "@/features/settings/campus-queries";
import { InvitePeopleForm } from "@/features/people/invite-people-form";
import { peopleListHref } from "@/features/people/breadcrumbs";
import { getCampusDirectoryAssignments, campusOversightPeopleRecords, campusTeamPeopleRecords, getCurrentCampusLeadOversight, getCurrentCampusLeadTeamDirectory } from "@/features/campus-lead/oversight-queries";
import { filterDashboardAvailabilityTeams } from "@/features/dashboard/team-availability";
import { getDashboardTeamAvailability } from "@/features/dashboard/team-availability-queries";
import { cookies } from "next/headers";

export default async function PeopleRoute({ searchParams }: { searchParams: Promise<{ filter?: string; q?: string; caseStatus?: string; workflowStage?: string; workflowSession?: string; campusStage?: string; campusSession?: string; availability?: string; campusId?: string }> }) {
  const [params, cookieStore] = await Promise.all([searchParams, cookies()]);
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], "/people");
  const coupleListStatus = normalizeCoupleListStatus(params.caseStatus);
  const isDashboardCoupleList = params.workflowStage !== undefined || params.workflowSession !== undefined;
  const dashboardFilter = isDashboardCoupleList ? { stage: params.workflowStage, session: params.workflowSession } : undefined;
  const filter = coupleListStatus || isDashboardCoupleList ? "couples" : normalizePeopleFilter(params.filter);
  const search = params.q ?? "";
  const isAdmin = identity.workspaces.includes("admin");
  const isCampusLeadOnly = !isAdmin && identity.roles.includes("campus_lead");
  const requestedCampusId = params.campusId ?? cookieStore.get("resonate-campus-filter")?.value ?? null;
  const activeCampuses = (await getCampusList()).filter((campus) => campus.active);
  const campusNames = new Map(activeCampuses.map(({ id, name }) => [id, name]));
  const selectedAdminCampusId = isAdmin && requestedCampusId && activeCampuses.some(({ id }) => id === requestedCampusId) ? requestedCampusId : null;
  const hasCampusDrilldown = isCampusLeadOnly && (typeof params.campusStage === "string" || typeof params.campusSession === "string");
  let campusIds: string[] = [];
  let result: Awaited<ReturnType<typeof getPeopleRecords>>;
  if (isCampusLeadOnly && (hasCampusDrilldown || filter === "all" || filter === "couples" || coupleListStatus)) {
    const scope = await getCurrentCampusLeadOversight(requestedCampusId);
    campusIds = scope.campusIds;
    if (requestedCampusId && !campusIds.includes(requestedCampusId)) {
      result = { records: [], error: "unauthorized" };
    } else {
      const assignedTeamIds = scope.rows.flatMap((row) => row.assigned_teams
        .filter((assignment) => (assignment as { assignment_type?: string }).assignment_type === "counselor")
        .map((assignment) => (assignment as { team_id?: string }).team_id)
        .filter((id): id is string => Boolean(id)));
      const assignments = await getCampusDirectoryAssignments(scope.teams, assignedTeamIds);
      const couples = campusOversightPeopleRecords(scope.rows, "couples", search, params.campusStage, params.campusSession, coupleListStatus ?? undefined, campusNames, assignments.names);
      if (filter === "all" && !hasCampusDrilldown) {
        const teamScope = await getCurrentCampusLeadTeamDirectory();
        const authorizedTeams = requestedCampusId ? teamScope.teams.filter((team) => team.campus_id === requestedCampusId) : teamScope.teams;
        const teams = campusTeamPeopleRecords(authorizedTeams, "coaches", search, undefined, campusNames, assignments.staff)
          .concat(campusTeamPeopleRecords(authorizedTeams, "counselors", search, undefined, campusNames, assignments.staff));
        result = { records: [...couples, ...teams].sort((left, right) => left.name.localeCompare(right.name)) };
      } else {
        result = { records: couples };
      }
    }
  } else if (isCampusLeadOnly && (filter === "coaches" || filter === "counselors")) {
    const scope = await getCurrentCampusLeadTeamDirectory();
    campusIds = scope.campusIds;
    if (requestedCampusId && !campusIds.includes(requestedCampusId)) {
      result = { records: [], error: "unauthorized" };
    } else {
      const availability = params.availability === "available" ? await getDashboardTeamAvailability() : null;
      const eligibleTeamIds = availability ? new Set(availability.error ? [] : filterDashboardAvailabilityTeams(availability.teams ?? [], "available").filter(({ role }) => filter === "coaches" ? role === "Coach" : role === "Counselor").map(({ id }) => id)) : undefined;
      const teams = requestedCampusId ? scope.teams.filter((team) => team.campus_id === requestedCampusId) : scope.teams;
      const assignments = await getCampusDirectoryAssignments(teams);
      result = availability?.error ? { records: [], error: "unavailable" } : { records: campusTeamPeopleRecords(teams, filter, search, eligibleTeamIds, campusNames, assignments.staff) };
    }
  } else {
    result = isCampusLeadOnly ? { records: [] } : await getPeopleRecords(filter, search, coupleListStatus, dashboardFilter, selectedAdminCampusId);
    if (isCampusLeadOnly) {
      const scope = await getCurrentCampusLeadTeamDirectory();
      campusIds = scope.campusIds;
    }
  }
  const authorizedCampusIds = isAdmin ? activeCampuses.map(({ id }) => id) : campusIds;
  const campuses = activeCampuses.filter(({ id }) => authorizedCampusIds.includes(id)).map(({ id, name }) => ({ id, name }));
  const selectedCampusId = requestedCampusId && authorizedCampusIds.includes(requestedCampusId) ? requestedCampusId : null;
  const returnTo = hasCampusDrilldown
    ? `/people?filter=couples${params.campusStage ? `&campusStage=${encodeURIComponent(params.campusStage)}` : `&campusSession=${encodeURIComponent(params.campusSession!)}`}${search ? `&q=${encodeURIComponent(search)}` : ""}`
    : coupleListStatus || dashboardFilter ? peopleListHref(filter, search, coupleListStatus, dashboardFilter) : peopleListHref(params.filter ?? "", search);
  return <WorkspaceShell workspace={isAdmin ? "admin" : "campus_lead"} activeHref="/people" identity={identity}><PeoplePage records={result.records} filter={filter} search={search} caseListStatus={coupleListStatus} dashboardFilter={dashboardFilter} returnTo={returnTo} error={result.error} isAdmin={isAdmin && !identity.isImpersonating} campusIds={campusIds} campusScope={isCampusLeadOnly} campusOversightList={hasCampusDrilldown} campusStage={params.campusStage} campusSession={params.campusSession} availability={isCampusLeadOnly && params.availability === "available"} campuses={campuses} selectedCampusId={selectedCampusId} inviteAction={!coupleListStatus && !dashboardFilter && isAdmin ? <InvitePeopleForm campuses={activeCampuses} isSuperAdmin={identity.roles.includes("super_admin")}/> : undefined} /></WorkspaceShell>;
}
