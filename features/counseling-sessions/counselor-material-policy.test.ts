import { describe, expect, it } from "vitest";

import { userCanManageCounselorMaterial, shouldLoadCounselorMaterialSnapshot } from "./counselor-material-policy";

describe("Counselor Material page-payload boundary", () => {
  it.each(["counselor", "coach", "campus_lead"])("loads only active-session snapshots for the %s workspace", (workspace) => {
    expect(shouldLoadCounselorMaterialSnapshot([workspace], workspace, "active")).toBe(true);
    expect(shouldLoadCounselorMaterialSnapshot([workspace], workspace, "completed")).toBe(false);
    expect(shouldLoadCounselorMaterialSnapshot([workspace], workspace, undefined)).toBe(false);
  });

  it("does not serialize private material into Couple or unrelated workspace payloads, including multi-role identities", () => {
    expect(shouldLoadCounselorMaterialSnapshot(["couple"], "counselor", "active")).toBe(false);
    expect(shouldLoadCounselorMaterialSnapshot(["couple", "admin"], "counselor", "active")).toBe(false);
    expect(shouldLoadCounselorMaterialSnapshot(["admin"], "admin", "active")).toBe(false);
    expect(shouldLoadCounselorMaterialSnapshot(["counselor"], "couple", "active")).toBe(false);
  });

  it("allows management only for Admin/Super Admin without any Couple role", () => {
    expect(userCanManageCounselorMaterial(["admin"])).toBe(true);
    expect(userCanManageCounselorMaterial(["super_admin"])).toBe(true);
    expect(userCanManageCounselorMaterial(["author"])).toBe(false);
    expect(userCanManageCounselorMaterial(["counselor"])).toBe(false);
    expect(userCanManageCounselorMaterial(["admin", "couple"])).toBe(false);
  });
});
