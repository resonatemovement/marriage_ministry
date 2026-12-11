import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestIdentity: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.requestIdentity }));

import { assertViewAsWritesAllowed, viewAsWriteBlockMessage } from "./view-as-context";

describe("View as User write boundary", () => {
  beforeEach(() => mocks.requestIdentity.mockReset());

  it.each(["campus_lead", "super_admin"])("preserves ordinary %s writes", async (role) => {
    mocks.requestIdentity.mockResolvedValue({ isImpersonating: false, effectiveIdentity: { roles: [role] } });
    await expect(assertViewAsWritesAllowed()).resolves.toBeUndefined();
  });

  it.each(["campus_lead", "couple", "counselor", "coach"])("blocks %s impersonated application writes", async (role) => {
    mocks.requestIdentity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { roles: [role] } });
    await expect(assertViewAsWritesAllowed()).rejects.toThrow("Changes are disabled while viewing as another user.");
  });

  it("returns safe action feedback while impersonating", async () => {
    mocks.requestIdentity.mockResolvedValue({ isImpersonating: true });
    await expect(viewAsWriteBlockMessage()).resolves.toBe("Changes are disabled while viewing as another user.");
  });

  it("fails closed when trusted identity verification fails", async () => {
    mocks.requestIdentity.mockImplementationOnce(async () => { throw new Error("invalid signed context"); });
    const feedback = await viewAsWriteBlockMessage();
    expect(feedback).toBe("We could not verify whether changes are allowed. Please try again.");
  });
});
