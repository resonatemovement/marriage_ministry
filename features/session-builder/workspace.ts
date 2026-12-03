export type SessionWorkspace = "material" | "homework" | "counselor-material";

export function sessionPreviewTabForWorkspace(workspace: SessionWorkspace) {
  if (workspace === "homework") return "homework";
  if (workspace === "counselor-material") return "counselor-material";
  return "material";
}

export function sessionWorkspaceFromSearch(value: string | undefined): SessionWorkspace {
  if (value === "homework") return "homework";
  if (value === "counselor-material") return "counselor-material";
  return "material";
}

export function sessionWorkspaceHref(sessionId: string, workspace: SessionWorkspace) {
  const base = `/session-builder/${sessionId}`;
  return workspace === "material" ? base : `${base}?workspace=${workspace}`;
}

export function sessionNavigationRequest(sessionId: string, currentSessionId: string, workspace: SessionWorkspace, hasUnsavedChanges: boolean) {
  if (sessionId === currentSessionId) return { destination: null, requiresConfirmation: false };
  return { destination: sessionWorkspaceHref(sessionId, workspace), requiresConfirmation: hasUnsavedChanges };
}
