import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { WorkspacePlaceholder } from "@/features/workspace/workspace-placeholder";
import { SessionsWorkspace } from "@/features/counseling-sessions/sessions-workspace";
import { getCounselingSessionCards } from "@/features/counseling-sessions/queries";
import { getCurrentCoachCounselors } from "@/features/counseling-sessions/workspace-queries";
import { getCoachCounselorNodes } from "@/features/counseling-sessions/oversight-rail-queries";
import { CoachCounselorsRail } from "@/features/counseling-sessions/workspace-rail";
import { CampusTeamCountTiles } from "@/features/campus-lead/campus-team-count-tiles";
import { getCurrentCampusLeadOversight } from "@/features/campus-lead/oversight-queries";
import { CoupleWorkspace } from "@/features/couple-workspace/workspace";
import { getCoupleWorkspaceData } from "@/features/couple-workspace/queries";
import { getOptionalCouplePrepareEnrichDocument } from "@/features/prepare-enrich/server";
import { getMyCounselingTeamAvailability } from "@/features/counseling-sessions/team-availability";
import { requireActiveWorkspace } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function WorkspaceRoute({ searchParams }: { searchParams?: Promise<{ prepareEnrichError?: string | string[] }> }) {
  const { identity, workspace } = await requireActiveWorkspace("/workspace");

  if (workspace === "campus_lead" || workspace === "coach" || workspace === "counselor") {
    if (workspace === "campus_lead") {
      const [cards, campusOversight, availability] = await Promise.all([getCounselingSessionCards(workspace), getCurrentCampusLeadOversight(), getMyCounselingTeamAvailability(workspace)]);
      return <WorkspaceShell workspace="campus_lead" activeHref="/workspace" identity={identity}><SessionsWorkspace cards={cards} workspaceRail={<CampusTeamCountTiles teams={campusOversight.teams} campusIds={campusOversight.campusIds} />} availability={availability} /></WorkspaceShell>;
    }
    if (workspace === "coach") {
      const [cards, counselors, availability] = await Promise.all([getCounselingSessionCards(workspace), getCurrentCoachCounselors(), identity.isImpersonating ? null : getMyCounselingTeamAvailability(workspace)]);
      const counselorNodes = await getCoachCounselorNodes(counselors);
      return <WorkspaceShell workspace="coach" activeHref="/workspace" identity={identity}><SessionsWorkspace cards={cards} workspaceRail={<CoachCounselorsRail counselors={counselorNodes} />} isCoachWorkspace availability={availability} readOnly={identity.isImpersonating} /></WorkspaceShell>;
    }
    const [cards, availability] = await Promise.all([getCounselingSessionCards(workspace), identity.isImpersonating ? null : getMyCounselingTeamAvailability(workspace)]);
    return <WorkspaceShell workspace="counselor" activeHref="/workspace" identity={identity}><SessionsWorkspace cards={cards} availability={availability} readOnly={identity.isImpersonating} /></WorkspaceShell>;
  }
  if (workspace === "couple") {
    const [data, prepareEnrich] = await Promise.all([getCoupleWorkspaceData(identity.id), getOptionalCouplePrepareEnrichDocument(identity.id)]);
    const params = await searchParams;
    const prepareEnrichError = params?.prepareEnrichError === "1";
    return <WorkspaceShell workspace="couple" activeHref="/workspace" identity={identity}><CoupleWorkspace data={data} prepareEnrich={prepareEnrich.document} prepareEnrichUnavailable={prepareEnrich.unavailable || prepareEnrichError} readOnly={identity.isImpersonating} /></WorkspaceShell>;
  }
  if (workspace === "admin") redirect("/dashboard");
  return <WorkspaceShell workspace={workspace} activeHref="/workspace" identity={identity}><WorkspacePlaceholder workspace={workspace} identity={identity} /></WorkspaceShell>;
}
