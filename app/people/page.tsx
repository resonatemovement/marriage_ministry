import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { PeoplePage } from "@/features/people/people-page";
import { getPeopleRecords } from "@/features/people/queries";
import { normalizeCoupleListStatus, normalizePeopleFilter } from "@/features/people/types";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { getCampusList } from "@/features/settings/campus-queries";
import { InvitePeopleForm } from "@/features/people/invite-people-form";
import { peopleListHref } from "@/features/people/breadcrumbs";
import { campusOversightPeopleRecords, campusTeamPeopleRecords, getCurrentCampusLeadOversight, getCurrentCampusLeadTeamDirectory } from "@/features/campus-lead/oversight-queries";
import { filterDashboardAvailabilityTeams } from "@/features/dashboard/team-availability";
import { getDashboardTeamAvailability } from "@/features/dashboard/team-availability-queries";

export default async function PeopleRoute({ searchParams }: { searchParams: Promise<{ filter?: string; q?: string; caseStatus?: string; workflowStage?: string; workflowSession?: string; campusStage?: string; campusSession?: string; availability?: string }> }) {
  const params = await searchParams;
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], "/people");
  const coupleListStatus = normalizeCoupleListStatus(params.caseStatus);
  const isDashboardCoupleList = params.workflowStage !== undefined || params.workflowSession !== undefined;
  const dashboardFilter = isDashboardCoupleList ? { stage: params.workflowStage, session: params.workflowSession } : undefined;
  const filter = coupleListStatus || isDashboardCoupleList ? "couples" : normalizePeopleFilter(params.filter);
  const search = params.q ?? "";
  const isAdmin = identity.workspaces.includes("admin");
  const isCampusLeadOnly = !isAdmin && identity.roles.includes("campus_lead");
  const hasCampusDrilldown = isCampusLeadOnly && (typeof params.campusStage === "string" || typeof params.campusSession === "string");
  let campusIds: string[] = [];
  let result: Awaited<ReturnType<typeof getPeopleRecords>>;
  if (hasCampusDrilldown) {
    const scope = await getCurrentCampusLeadOversight();
    campusIds = scope.campusIds;
    result = { records: campusOversightPeopleRecords(scope.rows, "couples", search, params.campusStage, params.campusSession) };
  } else if (isCampusLeadOnly && (filter === "coaches" || filter === "counselors")) {
    const scope = await getCurrentCampusLeadTeamDirectory();
    campusIds = scope.campusIds;
    const availability = params.availability === "available" ? await getDashboardTeamAvailability() : null;
    const eligibleTeamIds = availability ? new Set(availability.error ? [] : filterDashboardAvailabilityTeams(availability.teams ?? [], "available").filter(({ role }) => filter === "coaches" ? role === "Coach" : role === "Counselor").map(({ id }) => id)) : undefined;
    result = availability?.error ? { records: [], error: "unavailable" } : { records: campusTeamPeopleRecords(scope.teams, filter, search, eligibleTeamIds) };
  } else {
    result = await getPeopleRecords(filter, search, coupleListStatus, dashboardFilter);
    if (isCampusLeadOnly) {
      const scope = await getCurrentCampusLeadTeamDirectory();
      campusIds = scope.campusIds;
    }
  }
  const campuses = isAdmin ? (await getCampusList()).filter((campus) => campus.active) : [];
  const returnTo = hasCampusDrilldown
    ? `/people?filter=couples${params.campusStage ? `&campusStage=${encodeURIComponent(params.campusStage)}` : `&campusSession=${encodeURIComponent(params.campusSession!)}`}${search ? `&q=${encodeURIComponent(search)}` : ""}`
    : coupleListStatus || dashboardFilter ? peopleListHref(filter, search, coupleListStatus, dashboardFilter) : peopleListHref(params.filter ?? "", search);
  return <WorkspaceShell workspace={isAdmin ? "admin" : "campus_lead"} activeHref="/people" identity={identity}><PeoplePage records={result.records} filter={filter} search={search} caseListStatus={coupleListStatus} dashboardFilter={dashboardFilter} returnTo={returnTo} error={result.error} isAdmin={isAdmin && !identity.isImpersonating} campusIds={campusIds} campusScope={isCampusLeadOnly} campusOversightList={hasCampusDrilldown} campusStage={params.campusStage} campusSession={params.campusSession} availability={isCampusLeadOnly && params.availability === "available"} inviteAction={!coupleListStatus && !dashboardFilter && isAdmin ? <InvitePeopleForm campuses={campuses} isSuperAdmin={identity.roles.includes("super_admin")}/> : undefined} /></WorkspaceShell>;
}
