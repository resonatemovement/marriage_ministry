import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";

export type TrustedViewAsContext = {
  actorProfileId: string;
  subjectProfileId: string;
  workspace: "couple" | "counselor" | "coach" | "campus_lead";
  readOnly: true;
  expiresAt: string;
};

type ViewAsContextRpcClient = {
  rpc(name: "get_current_view_as_context"): PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

type ViewAsWriteGuardRpcClient = {
  auth: {
    getSession(): PromiseLike<{
      data: { session: { user: { id: string } } | null };
      error: { message: string } | null;
    }>;
  };
  rpc(name: "assert_view_as_writes_allowed"): PromiseLike<{
    data: unknown;
    error: { code?: string; message: string } | null;
  }>;
};

const VIEW_AS_WORKSPACES = new Set(["couple", "counselor", "coach", "campus_lead"]);

/**
 * Resolve only the request's database-verified View As context. Never accept
 * subject/workspace/session values from a browser as an authorization input.
 * The RPC is installed by the unapplied Stage 3A migration.
 */
export async function getTrustedViewAsContext(): Promise<TrustedViewAsContext | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await (supabase as unknown as ViewAsContextRpcClient).rpc(
    "get_current_view_as_context",
  );
  if (error) throw new Error("The current View as User session could not be verified.");
  if (data === null) return null;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The current View as User session could not be verified.");
  }

  const value = data as Record<string, unknown>;
  if (
    typeof value.actorProfileId !== "string" ||
    typeof value.subjectProfileId !== "string" ||
    typeof value.workspace !== "string" ||
    !VIEW_AS_WORKSPACES.has(value.workspace) ||
    value.readOnly !== true ||
    typeof value.expiresAt !== "string"
  ) {
    throw new Error("The current View as User session could not be verified.");
  }

  return {
    actorProfileId: value.actorProfileId,
    subjectProfileId: value.subjectProfileId,
    workspace: value.workspace as TrustedViewAsContext["workspace"],
    readOnly: true,
    expiresAt: value.expiresAt,
  };
}

/**
 * Existing Resource Library and PDF endpoints authorize the real authenticated
 * actor. Until they have subject-scoped equivalents, deny these privileged
 * reads inside an active View As request. The environment gate is coordinated
 * with Stage 3C activation; it stays off while the Stage 3A RPC is unapplied.
 */
export async function assertViewAsPrivilegedResourceReadAllowed(): Promise<void> {
  if (process.env.VIEW_AS_REQUEST_GUARD_ENABLED !== "true") return;
  if (await getTrustedViewAsContext()) throw new Error("Not authorized");
}

/**
 * Preflight for user-initiated writes and external side effects. Callers must
 * invoke this before sending email or using a privileged client. This is an
 * application request-path guard, not a database-wide DML barrier; it must be
 * enabled in coordination with View As activation and does not protect direct
 * PostgREST writes or previously issued bearer upload tokens.
 */
export async function assertViewAsWritesAllowed(): Promise<void> {
  // Stage 1's public activation RPC always returns `not_available`, and the
  // private lifecycle functions are not executable by application roles. The
  // request guard therefore stays off until Stage 3C coordinates the DB and
  // server configuration. This preserves normal writes while the DB RPC is
  // intentionally absent; it is not a client-controlled impersonation switch.
  if (process.env.VIEW_AS_REQUEST_GUARD_ENABLED !== "true") return;

  const supabase = await createServerSupabaseClient() as unknown as ViewAsWriteGuardRpcClient;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error("We could not verify whether changes are allowed. Please try again.");
  // Some token-based phone handoff routes are intentionally available without
  // an app login. They have no authenticated View As actor to protect.
  if (!sessionData.session?.user.id) return;

  const { error } = await supabase.rpc(
    "assert_view_as_writes_allowed",
  );
  if (error?.code === "42501" && error.message === "Application changes are disabled while viewing as another user.") {
    throw new Error("Changes are disabled while viewing as another user.");
  }
  if (error) throw new Error("We could not verify whether changes are allowed. Please try again.");
}

/** Return safe action feedback while failing closed if the trusted check fails. */
export async function viewAsWriteBlockMessage(): Promise<string | null> {
  try {
    await assertViewAsWritesAllowed();
    return null;
  } catch (error) {
    return error instanceof Error
      ? error.message
      : "We could not verify whether changes are allowed. Please try again.";
  }
}
