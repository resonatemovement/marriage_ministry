import type { CounselingOversightProgress } from "@/features/counseling-sessions/oversight-queries";

export type OperationalTeamRole = "campus_lead" | "coach" | "counselor";

export type OperationalHierarchyTeam = {
  id: string;
  name: string;
  campusId: string | null;
  campus: string | null;
  href?: string;
  role: OperationalTeamRole;
  photoUrl: string | null;
  progress?: CounselingOversightProgress[];
};

export type OperationalCampus = {
  id: string | null;
  name: string;
  campusLeads: OperationalHierarchyTeam[];
  coaches: Array<OperationalHierarchyTeam & { counselors: OperationalHierarchyTeam[] }>;
};

export type OperationalHierarchy = { campuses: OperationalCampus[] };

export function buildOperationalHierarchy(teams: OperationalHierarchyTeam[], coachCounselor: Array<{ coachId: string; counselorId: string }>): OperationalHierarchy {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const counselorsByCoach = new Map<string, OperationalHierarchyTeam[]>();
  coachCounselor.forEach(({ coachId, counselorId }) => {
    const counselor = byId.get(counselorId);
    if (counselor?.role === "counselor") counselorsByCoach.set(coachId, [...(counselorsByCoach.get(coachId) ?? []), counselor]);
  });
  const sort = <T extends OperationalHierarchyTeam>(items: T[]) => items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const campuses = new Map<string | null, OperationalCampus>();
  teams.forEach((team) => {
    const campus = campuses.get(team.campusId) ?? { id: team.campusId, name: team.campus ?? "Campus not assigned", campusLeads: [], coaches: [] };
    if (team.role === "campus_lead") campus.campusLeads.push(team);
    if (team.role === "coach") campus.coaches.push({ ...team, counselors: sort(counselorsByCoach.get(team.id) ?? []) });
    campuses.set(team.campusId, campus);
  });
  return { campuses: [...campuses.values()].map((campus) => ({ ...campus, campusLeads: sort(campus.campusLeads), coaches: sort(campus.coaches) })).sort((left, right) => left.name.localeCompare(right.name) || (left.id ?? "").localeCompare(right.id ?? "")) };
}
