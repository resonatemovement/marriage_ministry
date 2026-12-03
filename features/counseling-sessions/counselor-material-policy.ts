const counselorWorkspaces = new Set(["campus_lead", "coach", "counselor"]);

export function userCanManageCounselorMaterial(roles: readonly string[]) {
  return !roles.includes("couple") && roles.some((role) => role === "admin" || role === "super_admin");
}

export function shouldLoadCounselorMaterialSnapshot(roles: readonly string[], workspace: string, caseSessionStatus: string | undefined) {
  const canViewInWorkspace = counselorWorkspaces.has(workspace)
    || (workspace === "admin" && roles.some((role) => role === "admin" || role === "super_admin"));
  return !roles.includes("couple") && canViewInWorkspace && caseSessionStatus === "active";
}
