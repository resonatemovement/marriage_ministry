import { AttentionPanel } from "@/components/dashboard/attention-panel";
import { TeamAvailabilityCarousel } from "@/components/dashboard/team-availability-carousel";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import { WorkflowPanel } from "@/components/dashboard/workflow-panel";
import { dashboardMetrics } from "@/features/dashboard/data";
import { filterDashboardAvailabilityTeams } from "@/features/dashboard/team-availability";
import { getDashboardAttentionItems, getAdminDashboardCounts, getCampusLeadDashboardCounts, getDashboardCounselingProgression } from "@/features/dashboard/queries";
import { getDashboardTeamAvailability } from "@/features/dashboard/team-availability-queries";
import type { AuthenticatedIdentity } from "@/lib/auth/session";
import { CampusTeamCountTiles } from "@/features/campus-lead/campus-team-count-tiles";
import { campusOversightProgression, getCurrentCampusLeadOversight } from "@/features/campus-lead/oversight-queries";
import { PeopleTeamsRealtime } from "@/features/people/people-teams-realtime";
import { CampusTeamAvailabilityTiles } from "@/features/campus-lead/campus-team-availability-tiles";
import { WelcomeExperience } from "@/features/workspace/welcome-experience";
import { getFirstLoginWelcome } from "@/features/workspace/welcome-preferences-query";
import { PageContainer } from "@/components/layout/page-container";

export async function DashboardPage({ identity }: { identity: AuthenticatedIdentity }) {
  const isAdmin = identity.roles.includes("admin") || identity.roles.includes("super_admin");
  const campusOversightPromise = isAdmin ? null : getCurrentCampusLeadOversight();
  const [countsResult, attentionResult, teamAvailabilityResult, progressionResult, campusOversightResult] = await Promise.all([
    isAdmin ? getAdminDashboardCounts() : getCampusLeadDashboardCounts(campusOversightPromise ?? undefined),
    getDashboardAttentionItems(identity),
    getDashboardTeamAvailability(),
    getDashboardCounselingProgression(isAdmin),
    campusOversightPromise ?? Promise.resolve(null),
  ]);
  const counts = countsResult.error ? null : countsResult.counts;
  const welcome = await getFirstLoginWelcome(isAdmin ? "admin" : "campus_lead");
  const metrics = dashboardMetrics(counts);
  const coupleCount = new Set((campusOversightResult?.rows ?? []).map(({ couple_group_id }) => couple_group_id)).size;

  return <>
    <DashboardHeader scope={isAdmin ? "ministry" : "campus"} />
    <PageContainer width="wide">
      <p className="sr-only" aria-label={isAdmin ? "Ministry-wide Dashboard" : "Dashboard scoped to your assigned campuses"} />
      {welcome ? <div className="mb-6"><WelcomeExperience firstName={welcome.firstName} role={welcome.role} /></div> : null}
      <section aria-label="Dashboard metrics" className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}
      </section>

      {isAdmin ? <PeopleTeamsRealtime adminList dashboardInvalidation /> : <PeopleTeamsRealtime campusIds={campusOversightResult?.campusIds ?? []} dashboardInvalidation />}
      {isAdmin ? <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1.55fr)_minmax(21rem,0.85fr)]">
        <AttentionPanel items={attentionResult.error ? null : attentionResult.items} error={attentionResult.error !== null} />
        <TeamAvailabilityCarousel teams={teamAvailabilityResult.error ? null : filterDashboardAvailabilityTeams(teamAvailabilityResult.teams ?? [], "available")} error={teamAvailabilityResult.error !== null} />
      </div> : <>
        <div className="mt-7">
          <AttentionPanel items={attentionResult.error ? null : attentionResult.items} error={attentionResult.error !== null} />
        </div>
        <div className="mt-7">
          <CampusTeamCountTiles teams={campusOversightResult?.teams ?? []} coupleCount={coupleCount} />
        </div>
        <div className="mt-7">
          <CampusTeamAvailabilityTiles teams={teamAvailabilityResult.error ? null : filterDashboardAvailabilityTeams((teamAvailabilityResult.teams ?? []).filter(({ role }) => role === "Coach" || role === "Counselor"), "available")} error={teamAvailabilityResult.error !== null} />
        </div>
      </>}

      <div className="mt-7">
        <WorkflowPanel progression={isAdmin ? (progressionResult.error ? null : progressionResult.progression) : campusOversightResult ? campusOversightProgression(campusOversightResult.rows, progressionResult.error ? null : progressionResult.progression, counts?.openIntakeRequests ?? null) : null} canNavigate campusScope={!isAdmin} />
      </div>

      {!isAdmin ? <p className="mt-4 text-xs text-text-muted">Campus-wide staff and current Case oversight across your assigned campuses. Confidential counseling content remains available only through authorized personal workspaces.</p> : null}
    </PageContainer>
  </>;
}
