import type { AppRole } from "@/lib/counseling/domain";

// These workspaces have completed effective-user authorization and read-only checks.
export const VIEW_AS_WORKSPACE_ROLES = ["couple", "coach", "counselor", "campus_lead"] as const satisfies readonly AppRole[];
export type ViewAsWorkspaceRole = (typeof VIEW_AS_WORKSPACE_ROLES)[number];

const WORKSPACE_LABELS: Record<ViewAsWorkspaceRole, string> = { couple: "Couple", coach: "Coach", counselor: "Counselor", campus_lead: "Campus Lead" };

export function eligibleViewAsRoles(roles: readonly string[]): ViewAsWorkspaceRole[] {
  // A mixed-role administrative account is still an administrative target.
  // It must not become eligible merely by selecting one of its other roles.
  if (roles.includes("admin") || roles.includes("super_admin")) return [];
  return VIEW_AS_WORKSPACE_ROLES.filter((role) => roles.includes(role));
}

export function viewAsWorkspaceLabel(role: ViewAsWorkspaceRole) {
  return WORKSPACE_LABELS[role];
}

/** Escape LIKE wildcards so search text is treated literally by Postgres. */
export function escapeViewAsSearchTerm(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function normalizeViewAsSearchQuery(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

/** Returns null when submitting the same normalized query would duplicate a request. */
export function nextViewAsSearchQuery(input: string, lastSubmitted: string) {
  const nextQuery = normalizeViewAsSearchQuery(input);
  return nextQuery === lastSubmitted ? null : nextQuery;
}
