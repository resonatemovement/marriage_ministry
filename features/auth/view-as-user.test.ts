import { describe, expect, it } from "vitest";

import { eligibleViewAsRoles, escapeViewAsSearchTerm, viewAsWorkspaceLabel } from "./view-as-user";

describe("View as User target presentation", () => {
  it("offers the completed Couple, Coach, Counselor, and Campus Lead workspaces", () => {
    expect(eligibleViewAsRoles(["couple", "coach", "counselor"])).toEqual(["couple", "coach", "counselor"]);
    expect(eligibleViewAsRoles(["coach", "campus_lead"])).toEqual(["coach", "campus_lead"]);
    expect(eligibleViewAsRoles(["campus_lead", "author"])).toEqual(["campus_lead"]);
    expect(eligibleViewAsRoles(["admin", "couple", "coach"])).toEqual([]);
    expect(eligibleViewAsRoles(["admin", "super_admin"])).toEqual([]);
  });

  it("uses readable workspace labels", () => {
    expect(eligibleViewAsRoles(["couple", "coach", "counselor", "campus_lead"]).map(viewAsWorkspaceLabel)).toEqual(["Couple", "Coach", "Counselor", "Campus Lead"]);
  });

  it("escapes LIKE metacharacters so a search cannot widen its matching pattern", () => {
    expect(escapeViewAsSearchTerm("a%_\\b")).toBe("a\\%\\_\\\\b");
  });
});
