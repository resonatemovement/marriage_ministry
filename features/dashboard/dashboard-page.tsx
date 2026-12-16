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

export async function DashboardPage({ identity }: { identity: AuthenticatedIdentity }) {
  const isAdmin = identity.roles.includes("admin") || identity.roles.includes("super_admin");
  const [countsResult, attentionResult, teamAvailabilityResult, progressionResult, campusOversightResult] = await Promise.all([
    isAdmin ? getAdminDashboardCounts() : getCampusLeadDashboardCounts(),
    getDashboardAttentionItems(identity),
    getDashboardTeamAvailability(),
    getDashboardCounselingProgression(isAdmin),
    isAdmin ? Promise.resolve(null) : getCurrentCampusLeadOversight(),
  ]);
  const counts = countsResult.error ? null : countsResult.counts;
  const metrics = dashboardMetrics(counts, isAdmin, "/intake-requests?status=under_review");

  return <>
    <DashboardHeader scope={isAdmin ? "ministry" : "campus"} />
    <main className="mx-auto max-w-[1500px] p-5 sm:p-8 lg:p-10">
      <p className="sr-only" aria-label={isAdmin ? "Ministry-wide Dashboard" : "Dashboard scoped to your assigned campuses"} />
      <section aria-label="Dashboard metrics" className="grid items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}
      </section>

      {!isAdmin ? <PeopleTeamsRealtime campusIds={campusOversightResult?.campusIds ?? []} /> : null}
      {isAdmin ? <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1.55fr)_minmax(21rem,0.85fr)]">
        <AttentionPanel items={attentionResult.error ? null : attentionResult.items} error={attentionResult.error !== null} />
        <TeamAvailabilityCarousel teams={teamAvailabilityResult.error ? null : filterDashboardAvailabilityTeams(teamAvailabilityResult.teams ?? [], "available")} error={teamAvailabilityResult.error !== null} />
      </div> : <>
        <div className="mt-7 grid items-stretch gap-7 xl:grid-cols-[minmax(0,2fr)_minmax(21rem,1fr)]">
          <AttentionPanel items={attentionResult.error ? null : attentionResult.items} error={attentionResult.error !== null} />
          <CampusTeamCountTiles teams={campusOversightResult?.teams ?? []} campusIds={campusOversightResult?.campusIds ?? []} />
        </div>
        <div className="mt-7">
          <CampusTeamAvailabilityTiles teams={teamAvailabilityResult.error ? null : filterDashboardAvailabilityTeams((teamAvailabilityResult.teams ?? []).filter(({ role }) => role === "Coach" || role === "Counselor"), "available")} error={teamAvailabilityResult.error !== null} />
        </div>
      </>}

      <div className="mt-7">
        <WorkflowPanel progression={isAdmin ? (progressionResult.error ? null : progressionResult.progression) : campusOversightResult ? campusOversightProgression(campusOversightResult.rows, progressionResult.error ? null : progressionResult.progression) : null} canNavigate campusScope={!isAdmin} />
      </div>

      {!isAdmin ? <p className="mt-4 text-xs text-text-muted">Campus-wide staff and current Case oversight across your assigned campuses. Confidential counseling content remains available only through authorized personal workspaces.</p> : null}
    </main>
  </>;
}
