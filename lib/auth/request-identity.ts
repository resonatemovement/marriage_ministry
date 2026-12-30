import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";

import { getActorIdentityContext, loadIdentity } from "./identity";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { getCurrentViewAsDatabaseContext } from "@/features/auth/view-as-session";

export const IMPERSONATION_COOKIE_NAME = "resonate-view-as";
export const IMPERSONATION_MAX_AGE_SECONDS = 60 * 60;

export type ImpersonationPayload = {
  actorSessionId: string;
  actorUserId: string;
  expiresAt: number;
  issuedAt: number;
  targetUserId: string;
  workspace: "couple" | "coach" | "counselor" | "campus_lead";
};

export function impersonationMatchesActor(payload: ImpersonationPayload | null, actorUserId: string, actorSessionId: string | null) {
  return Boolean(payload && actorSessionId && payload.actorUserId === actorUserId && payload.actorSessionId === actorSessionId);
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function signingKey() {
  const key = process.env.VIEW_AS_SIGNING_SECRET?.trim();
  if (!key || key.length < 32) throw new Error("View as User signing is not configured.");
  return key;
}

export function isViewAsSigningConfigured() {
  return Boolean(process.env.VIEW_AS_SIGNING_SECRET?.trim() && process.env.VIEW_AS_SIGNING_SECRET!.trim().length >= 32);
}

function signature(value: string) {
  return createHmac("sha256", signingKey()).update(value).digest("base64url");
}

export function createImpersonationCookieValue(actorUserId: string, actorSessionId: string, targetUserId: string, workspace: ImpersonationPayload["workspace"] = "couple") {
  if (![actorUserId, targetUserId].every((value) => uuidPattern.test(value)) || !actorSessionId || actorUserId === targetUserId) {
    throw new Error("Invalid View as User identity.");
  }
  const issuedAt = Date.now();
  const payload = Buffer.from(JSON.stringify({
    actorSessionId,
    actorUserId,
    expiresAt: issuedAt + IMPERSONATION_MAX_AGE_SECONDS * 1000,
    issuedAt,
    targetUserId,
    workspace,
  } satisfies ImpersonationPayload)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function parseImpersonationCookieValue(value: string | undefined): ImpersonationPayload | null {
  if (!value) return null;
  const [payload, suppliedSignature, extra] = value.split(".");
  if (!payload || !suppliedSignature || extra) return null;
  let expectedSignature: string;
  try { expectedSignature = signature(payload); }
  catch { return null; }
  const expected = Buffer.from(expectedSignature);
  const supplied = Buffer.from(suppliedSignature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<ImpersonationPayload>;
    if (
      typeof parsed.actorUserId !== "string" || !uuidPattern.test(parsed.actorUserId)
      || typeof parsed.targetUserId !== "string" || !uuidPattern.test(parsed.targetUserId)
      || parsed.actorUserId === parsed.targetUserId
      || typeof parsed.actorSessionId !== "string" || !parsed.actorSessionId
      || typeof parsed.issuedAt !== "number" || !Number.isFinite(parsed.issuedAt)
      || typeof parsed.expiresAt !== "number" || !Number.isFinite(parsed.expiresAt)
      || parsed.expiresAt <= Date.now()
      || parsed.expiresAt <= parsed.issuedAt
      || parsed.expiresAt - parsed.issuedAt > IMPERSONATION_MAX_AGE_SECONDS * 1000
      || !["couple", "coach", "counselor", "campus_lead"].includes(parsed.workspace as string)
    ) return null;
    return parsed as ImpersonationPayload;
  } catch {
    return null;
  }
}

export const getRequestIdentity = cache(async () => {
  const actor = await getActorIdentityContext();
  if (!actor) return null;

  const cookieStore = await cookies();
  const payload = parseImpersonationCookieValue(cookieStore.get(IMPERSONATION_COOKIE_NAME)?.value);
  const actorEligible = actor.identity.accountStage === "active" && actor.identity.roles.includes("super_admin");
  const payloadMatchesActor = impersonationMatchesActor(payload, actor.identity.id, actor.actorSessionId);
  if (!actorEligible || !payloadMatchesActor || !payload) {
    return { actorIdentity: actor.identity, effectiveIdentity: actor.identity, isImpersonating: false };
  }

  const databaseContext = await getCurrentViewAsDatabaseContext();
  if (!databaseContext
    || databaseContext.actorProfileId !== actor.identity.id
    || databaseContext.subjectProfileId !== payload.targetUserId
    || databaseContext.workspace !== payload.workspace
    || databaseContext.readOnly !== true) {
    return { actorIdentity: actor.identity, effectiveIdentity: actor.identity, isImpersonating: false };
  }

  const target = await loadIdentity(
    createServiceRoleSupabaseClient(),
    payload.targetUserId,
    actor.identity.id,
    actor.identity.displayName,
  );
  const targetEligible = target.accountStage === "active"
    && target.roles.includes(payload.workspace)
    && !target.roles.includes("admin")
    && !target.roles.includes("super_admin");
  if (!targetEligible) {
    return { actorIdentity: actor.identity, effectiveIdentity: actor.identity, isImpersonating: false };
  }

  return {
    actorIdentity: actor.identity,
    effectiveIdentity: { ...target, roles: [payload.workspace], workspaces: [payload.workspace] },
    isImpersonating: true,
  };
});

export async function clearImpersonationCookie() {
  (await cookies()).set(IMPERSONATION_COOKIE_NAME, "", {
    httpOnly: true,
    maxAge: 0,
    path: "/",
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  });
}

export async function setImpersonationCookie(value: string) {
  (await cookies()).set(IMPERSONATION_COOKIE_NAME, value, {
    httpOnly: true,
    maxAge: IMPERSONATION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  });
}
