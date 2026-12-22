import { describe, expect, it } from "vitest";

import { buildOperationalHierarchy, type OperationalHierarchyTeam } from "./operational-hierarchy-model";

const team = (id: string, role: OperationalHierarchyTeam["role"], campusId = "fremont"): OperationalHierarchyTeam => ({ id, role, name: id, campusId, campus: campusId, photoUrl: null });

describe("operational hierarchy", () => {
  it("groups Campus Lead Teams and Coaches by campus and preserves Coach supervision", () => {
    const hierarchy = buildOperationalHierarchy([team("lead-a", "campus_lead"), team("lead-b", "campus_lead"), team("coach", "coach"), team("counselor", "counselor")], [{ coachId: "coach", counselorId: "counselor" }]);
    expect(hierarchy.campuses[0]?.campusLeads.map(({ id }) => id)).toEqual(["lead-a", "lead-b"]);
    expect(hierarchy.campuses[0]?.coaches[0]?.counselors.map(({ id }) => id)).toEqual(["counselor"]);
  });

  it("shows a Coach for its campus even when no Campus Lead assignment exists", () => {
    const hierarchy = buildOperationalHierarchy([team("lead", "campus_lead"), team("coach", "coach")], []);
    expect(hierarchy.campuses[0]?.coaches.map(({ id }) => id)).toEqual(["coach"]);
  });

  it("excludes couples and never retypes operational teams as counselors", () => {
    const hierarchy = buildOperationalHierarchy([team("lead", "campus_lead"), team("coach", "coach")], []);
    expect(hierarchy.campuses[0]?.coaches[0]).toMatchObject({ id: "coach", role: "coach", counselors: [] });
  });

  it("keeps teams separate across campus affiliations", () => {
    const hierarchy = buildOperationalHierarchy([team("lead", "campus_lead", "fremont"), team("coach", "coach", "oakland")], []);
    expect(hierarchy.campuses).toHaveLength(2);
    expect(hierarchy.campuses.find(({ id }) => id === "oakland")?.coaches.map(({ id }) => id)).toEqual(["coach"]);
  });
});
