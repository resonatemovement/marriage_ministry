import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createImpersonationCookieValue,
  IMPERSONATION_MAX_AGE_SECONDS,
  impersonationMatchesActor,
  parseImpersonationCookieValue,
} from "./request-identity";

const actorId = "11111111-1111-4111-8111-111111111111";
const targetId = "22222222-2222-4222-8222-222222222222";

describe("signed View as User state", () => {
  beforeEach(() => {
    vi.stubEnv("VIEW_AS_SIGNING_SECRET", "test-only-view-as-secret-that-is-long-enough");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T18:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("round-trips signed actor, target, session, and Couple workspace state", () => {
    expect(parseImpersonationCookieValue(createImpersonationCookieValue(actorId, "session-1", targetId))).toMatchObject({
      actorSessionId: "session-1",
      actorUserId: actorId,
      targetUserId: targetId,
      workspace: "couple",
    });
  });

  it("round-trips the selected Counselor workspace in signed context", () => {
    expect(parseImpersonationCookieValue(createImpersonationCookieValue(actorId, "session-1", targetId, "counselor"))).toMatchObject({
      targetUserId: targetId,
      workspace: "counselor",
    });
  });

  it("round-trips the selected Campus Lead workspace in signed context", () => {
    expect(parseImpersonationCookieValue(createImpersonationCookieValue(actorId, "session-1", targetId, "campus_lead"))).toMatchObject({
      targetUserId: targetId,
      workspace: "campus_lead",
    });
  });

  it("rejects forged state", () => {
    const value = createImpersonationCookieValue(actorId, "session-1", targetId);
    expect(parseImpersonationCookieValue(`${value.slice(0, -1)}x`)).toBeNull();
  });

  it("rejects expired state", () => {
    const value = createImpersonationCookieValue(actorId, "session-1", targetId);
    vi.advanceTimersByTime((IMPERSONATION_MAX_AGE_SECONDS + 1) * 1000);
    expect(parseImpersonationCookieValue(value)).toBeNull();
  });

  it("invalidates state after logout or a different authenticated session", () => {
    const payload = parseImpersonationCookieValue(createImpersonationCookieValue(actorId, "session-1", targetId));
    expect(impersonationMatchesActor(payload, actorId, "session-1")).toBe(true);
    expect(impersonationMatchesActor(payload, actorId, "session-2")).toBe(false);
    expect(impersonationMatchesActor(payload, actorId, null)).toBe(false);
  });

  it("requires an independent signing secret", () => {
    vi.stubEnv("VIEW_AS_SIGNING_SECRET", "");
    expect(() => createImpersonationCookieValue(actorId, "session-1", targetId)).toThrow("signing is not configured");
  });
});
