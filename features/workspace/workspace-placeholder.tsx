import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import type { AuthenticatedIdentity } from "@/lib/auth/session";
import { getWorkspaceDefinition, type WorkspaceId } from "@/lib/workspaces";
import { WelcomeEmptyState } from "./welcome-empty-state";

import { PageContainer } from "@/components/layout/page-container";

export function WorkspacePlaceholder({
  workspace,
  identity,
}: {
  workspace: Exclude<WorkspaceId, "admin">;
  identity: AuthenticatedIdentity;
}) {
  const definition = getWorkspaceDefinition(workspace);

  return (
    <WorkspaceShell workspace={workspace} activeHref={definition.href} identity={identity}>
      <PageContainer width="wide">
        <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">
          {definition.label}
        </p>
        <h1 className="font-heading mt-1 text-2xl font-bold text-text-primary">
          {definition.label}
        </h1>
        <WelcomeEmptyState title={`Your ${definition.label.replace(" Workspace", "")} is ready`} message={definition.placeholderMessage ?? "Your workspace will grow as your ministry work begins. You can return here anytime."} />
      </PageContainer>
    </WorkspaceShell>
  );
}
