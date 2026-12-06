import { describe, expect, it } from "vitest";

import { eligibleViewAsRoles, escapeViewAsSearchTerm, viewAsWorkspaceLabel } from "./view-as-user";

describe("View as User Stage 2 target presentation", () => {
  it("offers only eligible workspaces while retaining eligible roles on multi-role profiles", () => {
    expect(eligibleViewAsRoles(["couple", "coach", "counselor"])).toEqual(["couple", "counselor", "coach"]);
    expect(eligibleViewAsRoles(["admin", "couple", "coach"])).toEqual([]);
    expect(eligibleViewAsRoles(["admin", "super_admin"])).toEqual([]);
  });

  it("uses readable workspace labels", () => {
    expect(eligibleViewAsRoles(["campus_lead", "counselor"]).map(viewAsWorkspaceLabel)).toEqual(["counselor", "campus_lead"].map((role) => role === "counselor" ? "Counselor" : "Campus Lead"));
  });

  it("escapes LIKE metacharacters so a search cannot widen its matching pattern", () => {
    expect(escapeViewAsSearchTerm("a%_\\b")).toBe("a\\%\\_\\\\b");
  });
});
