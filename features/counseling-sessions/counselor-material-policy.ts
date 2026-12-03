const counselorWorkspaces = new Set(["campus_lead", "coach", "counselor"]);

export function userCanManageCounselorMaterial(roles: readonly string[]) {
  return !roles.includes("couple") && roles.some((role) => role === "admin" || role === "super_admin");
}

export function shouldLoadCounselorMaterialSnapshot(roles: readonly string[], workspace: string, caseSessionStatus: string | undefined) {
  return !roles.includes("couple") && counselorWorkspaces.has(workspace) && caseSessionStatus === "active";
}
