import type { WorkspaceId } from "@/lib/workspaces";
import type { WelcomeRole } from "./welcome-content";

export const roleForWorkspace: Record<WorkspaceId, WelcomeRole[]> = {
  admin: ["super_admin", "admin"],
  campus_lead: ["campus_lead"],
  coach: ["coach"],
  counselor: ["counselor"],
  couple: ["couple"],
  author: ["author"],
};

export function eligibleWelcomeRole(input: { active: boolean; onboardingCompletedAt: string | null; roles: readonly string[]; dismissed: boolean }, workspace: WorkspaceId): WelcomeRole | null {
  if (!input.active || !input.onboardingCompletedAt || input.dismissed) return null;
  return roleForWorkspace[workspace].find((role) => input.roles.includes(role)) ?? null;
}
