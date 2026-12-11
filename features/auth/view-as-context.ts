import "server-only";

import { getRequestIdentity } from "@/lib/auth/request-identity";

/**
 * Preflight for user-initiated writes and external side effects. Callers must
 * invoke this before sending email or using a privileged client. This is an
 * application request-path guard, not a database-wide DML barrier. It does not protect direct
 * PostgREST writes or previously issued bearer upload tokens.
 */
export async function assertViewAsWritesAllowed(): Promise<void> {
  const resolved = await getRequestIdentity();
  if (resolved?.isImpersonating) throw new Error("Changes are disabled while viewing as another user.");
}

/** Return safe action feedback while failing closed if the trusted check fails. */
export async function viewAsWriteBlockMessage(): Promise<string | null> {
  try {
    await assertViewAsWritesAllowed();
    return null;
  } catch (error) {
    return error instanceof Error && error.message === "Changes are disabled while viewing as another user."
      ? error.message
      : "We could not verify whether changes are allowed. Please try again.";
  }
}
