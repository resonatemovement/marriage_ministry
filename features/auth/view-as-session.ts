import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";

export type ViewAsWorkspace = "couple" | "coach" | "counselor" | "campus_lead";

export type ViewAsDatabaseContext = {
  actorProfileId: string;
  subjectProfileId: string;
  workspace: ViewAsWorkspace;
  readOnly: true;
};

type ViewAsRpcResponse = {
  ok?: unknown;
  code?: unknown;
  session_id?: unknown;
  ended?: unknown;
};

type ViewAsContextResponse = {
  actorProfileId?: unknown;
  subjectProfileId?: unknown;
  workspace?: unknown;
  readOnly?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isWorkspace(value: unknown): value is ViewAsWorkspace {
  return value === "couple" || value === "coach" || value === "counselor" || value === "campus_lead";
}

export async function startViewAsDatabaseSession(subjectProfileId: string, workspace: ViewAsWorkspace) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("request_view_as_session", {
    target_subject_id: subjectProfileId,
    target_workspace: workspace,
  });
  if (error || !isRecord(data)) return false;
  const response = data as ViewAsRpcResponse;
  return response.ok === true && typeof response.session_id === "string";
}

export async function getCurrentViewAsDatabaseContext(): Promise<ViewAsDatabaseContext | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("get_current_view_as_context");
    if (error || !isRecord(data)) return null;
    const context = data as ViewAsContextResponse;
    if (typeof context.actorProfileId !== "string"
      || typeof context.subjectProfileId !== "string"
      || !isWorkspace(context.workspace)
      || context.readOnly !== true) return null;
    return {
      actorProfileId: context.actorProfileId,
      subjectProfileId: context.subjectProfileId,
      workspace: context.workspace,
      readOnly: true,
    };
  } catch {
    return null;
  }
}

export async function endCurrentViewAsDatabaseSession() {
  const supabase = await createServerSupabaseClient();
  const { data: context, error: contextError } = await supabase.rpc("get_current_view_as_context");
  if (contextError) return false;
  if (context === null) return true;
  if (!isRecord(context)) return false;

  const lifecycleClient = supabase as unknown as {
    rpc(name: "end_current_view_as_session"): Promise<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await lifecycleClient.rpc("end_current_view_as_session");
  if (error || !isRecord(data)) return false;
  return (data as ViewAsRpcResponse).ok === true;
}
