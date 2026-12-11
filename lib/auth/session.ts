import "server-only";

import { redirect } from "next/navigation";

import type { AppRole } from "@/lib/counseling/domain";
import {
  defaultWorkspaceForRoles,
  type WorkspaceId,
} from "@/lib/workspaces";
import { getRequestIdentity } from "./request-identity";
import type { AuthenticatedIdentity } from "./identity";

import {
  defaultWorkspaceDestination,
  loginDestination,
} from "./authorization";
import { getActiveWorkspace } from "./active-workspace";

export type { AuthenticatedIdentity } from "./identity";

export async function getAuthenticatedIdentity(): Promise<AuthenticatedIdentity | null> {
  return (await getRequestIdentity())?.effectiveIdentity ?? null;
}

export async function requireDefaultWorkspace(path: string) {
  const identity = await getAuthenticatedIdentity();

  if (!identity) redirect(loginDestination(path));
  if (identity.accountStage === "password_required") redirect("/auth/create-password");
  if (identity.accountStage === "onboarding") redirect("/onboarding");
  if (identity.accountStage !== "active") redirect("/login?error=activation");
  if (!identity.workspaces.length) redirect("/login?error=access");

  const workspace = defaultWorkspaceForRoles(identity.roles)?.id;
  if (!workspace) redirect("/login?error=access");

  return { identity, workspace };
}

export async function requireActiveWorkspace(path: string) {
  const { identity, workspace: defaultWorkspace } = await requireDefaultWorkspace(path);
  const workspace = await getActiveWorkspace(identity.workspaces, defaultWorkspace);

  return { identity, workspace: workspace! };
}

export async function requireWorkspace(workspace: WorkspaceId, path: string) {
  const { identity } = await requireDefaultWorkspace(path);

  if (!identity.workspaces.includes(workspace)) {
    redirect(defaultWorkspaceDestination(identity.workspaces)!);
  }

  return identity;
}

export async function requireOneOfWorkspaces(workspaces: readonly WorkspaceId[], path: string) {
  const { identity } = await requireDefaultWorkspace(path);
  if (!workspaces.some((workspace) => identity.workspaces.includes(workspace))) {
    redirect(defaultWorkspaceDestination(identity.workspaces)!);
  }
  return identity;
}

export async function requireOneOfRoles(roles: readonly AppRole[], path: string) {
  const { identity } = await requireDefaultWorkspace(path);
  if (!roles.some((role) => identity.roles.includes(role))) {
    redirect(defaultWorkspaceDestination(identity.workspaces)!);
  }
  return identity;
}
