import "server-only";

import type { CoachCounselor } from "./workspace-queries";
import type { TeamDirectoryRow } from "@/features/campus-lead/oversight-queries";
import { operationalTeamDisplayName } from "@/features/people/types";
import { getCounselingOversightProgress, getOversightCounselorTeams } from "./oversight-queries";

export type OversightTeamNode = {
  id: string;
  name: string;
  campus: string | null;
  href: string;
  role: "Coach" | "Counselor";
  cases: Awaited<ReturnType<typeof getCounselingOversightProgress>>;
  children: OversightTeamNode[];
};

export async function getCoachCounselorNodes(counselors: readonly CoachCounselor[]): Promise<OversightTeamNode[]> {
  return Promise.all(counselors.map(async (team) => ({
    id: team.id,
    name: team.name,
    campus: team.campus,
    href: `/workspace/counselors/${team.id}`,
    role: "Counselor" as const,
    cases: await getCounselingOversightProgress(team.id),
    children: [],
  })));
}

export async function getOversightCounselorNodes(coachTeamId: string, destination: "people" | "coach-workspace" = "people"): Promise<OversightTeamNode[]> {
  const counselors = await getOversightCounselorTeams(coachTeamId);
  return Promise.all(counselors.map(async (team) => ({
    id: team.id,
    name: team.name,
    campus: team.campus,
    href: destination === "people" ? `/people/${team.id}` : `/workspace/counselors/${team.id}`,
    role: "Counselor" as const,
    cases: await getCounselingOversightProgress(team.id),
    children: [],
  })));
}

/** Restores Campus Lead Coach → Counselor → Case drill-down from the authorized campus directory. */
export async function getCampusLeadCoachNodes(teams: readonly TeamDirectoryRow[]): Promise<OversightTeamNode[]> {
  const coaches = teams.filter((team) => team.team_type === "coach_team");
  const nodes = await Promise.all(coaches.map(async (team) => {
    const [counselors, cases] = await Promise.all([
      getOversightCounselorTeams(team.team_id),
      getCounselingOversightProgress(team.team_id),
    ]);
    const children = await Promise.all(counselors.map(async (counselor) => ({
      id: counselor.id,
      name: counselor.name,
      campus: counselor.campus,
      href: `/people/${counselor.id}`,
      role: "Counselor" as const,
      cases: await getCounselingOversightProgress(counselor.id),
      children: [],
    })));
    const name = operationalTeamDisplayName({
      group_type: team.team_type,
      name: team.team_name,
      group_members: team.active_members.map((member) => ({ ended_at: null, member_position: member.member_position, profile: { id: member.profile_id, first_name: member.first_name, last_name: member.last_name } })),
      invitations: team.pending_invitations,
    }) ?? team.team_name;
    return { id: team.team_id, name, campus: team.campus_name ?? null, href: `/workspace/coaches/${team.team_id}`, role: "Coach" as const, cases, children };
  }));
  return nodes.sort((left, right) => left.name.localeCompare(right.name));
}
