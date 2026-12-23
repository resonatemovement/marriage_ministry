import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { DashboardPage } from "@/features/dashboard/dashboard-page";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";

export default async function SharedDashboardRoute() {
  const identity = await requireOneOfWorkspaces(["admin", "campus_lead"], "/dashboard");
  const workspace = identity.roles.includes("admin") || identity.roles.includes("super_admin") ? "admin" : "campus_lead";
  const scope = workspace === "admin" ? "ministry" : "campus";
  return <WorkspaceShell workspace={workspace} activeHref="/dashboard" identity={identity} header={<DashboardHeader scope={scope} />}><DashboardPage identity={identity} /></WorkspaceShell>;
}
