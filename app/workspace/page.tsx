import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { WorkspacePlaceholder } from "@/features/workspace/workspace-placeholder";
import { SessionsWorkspace } from "@/features/counseling-sessions/sessions-workspace";
import { getCounselingSessionCards } from "@/features/counseling-sessions/queries";
import { getCurrentCoachCounselors, getCurrentWorkspaceRealtimeTeamIds, getCurrentWorkspaceTeamRelationships } from "@/features/counseling-sessions/workspace-queries";
import { getCoachCounselorNodes } from "@/features/counseling-sessions/oversight-rail-queries";
import { CoachCounselorsRail, WorkspaceRelationshipCard } from "@/features/counseling-sessions/workspace-rail";
import { getCurrentCampusLeadOversight } from "@/features/campus-lead/oversight-queries";
import { CoupleWorkspace } from "@/features/couple-workspace/workspace";
import { getCoupleWorkspaceData } from "@/features/couple-workspace/queries";
import { getOptionalCouplePrepareEnrichDocument } from "@/features/prepare-enrich/server";
import { getMyCounselingTeamAvailability } from "@/features/counseling-sessions/team-availability";
import { requireActiveWorkspace } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { PeopleTeamsRealtime } from "@/features/people/people-teams-realtime";
import { WelcomeExperience } from "@/features/workspace/welcome-experience";
import { getFirstLoginWelcome } from "@/features/workspace/welcome-preferences-query";
import { getOperationalHierarchy, getCurrentWorkspaceOperationalHierarchy } from "@/features/people/operational-hierarchy-queries";
import { pageContainerClassName } from "@/components/layout/page-container";

export default async function WorkspaceRoute({ searchParams }: { searchParams?: Promise<{ prepareEnrichError?: string | string[] }> }) {
  const { identity, workspace } = await requireActiveWorkspace("/workspace");

  const welcome = await getFirstLoginWelcome(workspace);
  const welcomeBlock = welcome ? <div className={pageContainerClassName({ className: "pb-0" })}><WelcomeExperience firstName={welcome.firstName} role={welcome.role} /></div> : null;

  if (workspace === "campus_lead" || workspace === "coach" || workspace === "counselor") {
    if (workspace === "campus_lead") {
      const [cards, campusOversight, availability] = await Promise.all([getCounselingSessionCards(workspace), getCurrentCampusLeadOversight(), getMyCounselingTeamAvailability(workspace)]);
      const hierarchy = identity.isImpersonating ? null : await getOperationalHierarchy(campusOversight.campusIds);
      return <WorkspaceShell workspace="campus_lead" activeHref="/workspace" identity={identity}>{welcomeBlock}{!identity.isImpersonating ? <PeopleTeamsRealtime campusIds={campusOversight.campusIds} /> : null}<SessionsWorkspace cards={cards} isCampusLeadWorkspace availability={availability} hierarchy={hierarchy} currentTeamId={availability?.teamId} readOnly={identity.isImpersonating} /></WorkspaceShell>;
    }
    if (workspace === "coach") {
      const [cards, counselors, relationships, availability, teamIds, hierarchy] = await Promise.all([getCounselingSessionCards(workspace), getCurrentCoachCounselors(), identity.isImpersonating ? Promise.resolve([]) : getCurrentWorkspaceTeamRelationships(workspace), identity.isImpersonating ? null : getMyCounselingTeamAvailability(workspace), identity.isImpersonating ? Promise.resolve([]) : getCurrentWorkspaceRealtimeTeamIds(workspace), identity.isImpersonating ? Promise.resolve(null) : getCurrentWorkspaceOperationalHierarchy(workspace)]);
      const counselorNodes = await getCoachCounselorNodes(counselors);
      const leadRelationships = relationships.filter((team) => team.relationshipType === "campus_lead");
      const workspaceRail = <div className="space-y-4"><WorkspaceRelationshipCard title="Campus Leads" relationships={leadRelationships} empty="Campus Lead relationships for your team will appear here." /><CoachCounselorsRail counselors={counselorNodes} /></div>;
      return <WorkspaceShell workspace="coach" activeHref="/workspace" identity={identity}>{welcomeBlock}{!identity.isImpersonating ? <PeopleTeamsRealtime teamIds={teamIds} /> : null}<SessionsWorkspace cards={cards} workspaceRail={workspaceRail} isCoachWorkspace availability={availability} hierarchy={hierarchy} currentTeamId={availability?.teamId} readOnly={identity.isImpersonating} /></WorkspaceShell>;
    }
    const [cards, relationships, availability, teamIds, hierarchy] = await Promise.all([getCounselingSessionCards(workspace), identity.isImpersonating ? Promise.resolve([]) : getCurrentWorkspaceTeamRelationships(workspace), identity.isImpersonating ? null : getMyCounselingTeamAvailability(workspace), identity.isImpersonating ? Promise.resolve([]) : getCurrentWorkspaceRealtimeTeamIds(workspace), identity.isImpersonating ? Promise.resolve(null) : getCurrentWorkspaceOperationalHierarchy(workspace)]);
    const leadRelationships = relationships.filter((team) => team.relationshipType === "campus_lead");
    const coachRelationships = relationships.filter((team) => team.relationshipType === "coach");
    const workspaceRail = <div className="space-y-4"><WorkspaceRelationshipCard title="Campus Leads" relationships={leadRelationships} empty="Campus Lead relationships for your team will appear here." /><WorkspaceRelationshipCard title="Assigned Coach" relationships={coachRelationships} empty="An assigned Coach Team will appear here." /></div>;
    return <WorkspaceShell workspace="counselor" activeHref="/workspace" identity={identity}>{welcomeBlock}{!identity.isImpersonating ? <PeopleTeamsRealtime teamIds={teamIds} /> : null}<SessionsWorkspace cards={cards} workspaceRail={workspaceRail} availability={availability} hierarchy={hierarchy} currentTeamId={availability?.teamId} readOnly={identity.isImpersonating} /></WorkspaceShell>;
  }
  if (workspace === "couple") {
    const [data, prepareEnrich] = await Promise.all([getCoupleWorkspaceData(identity.id), getOptionalCouplePrepareEnrichDocument(identity.id)]);
    const params = await searchParams;
    const prepareEnrichError = params?.prepareEnrichError === "1";
    return <WorkspaceShell workspace="couple" activeHref="/workspace" identity={identity}>{welcomeBlock}<CoupleWorkspace data={data} prepareEnrich={prepareEnrich.document} prepareEnrichUnavailable={prepareEnrich.unavailable || prepareEnrichError} readOnly={identity.isImpersonating} assessmentProfileId={identity.id} /></WorkspaceShell>;
  }
  if (workspace === "admin") redirect("/dashboard");
  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}>{welcomeBlock}<WorkspacePlaceholder workspace={workspace} identity={identity} /></WorkspaceShell>;
}
