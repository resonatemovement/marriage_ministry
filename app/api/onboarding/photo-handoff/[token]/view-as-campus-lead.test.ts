import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestIdentity: vi.fn(), upload: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/request-identity", () => ({ getRequestIdentity: mocks.requestIdentity }));
vi.mock("@/features/onboarding/handoff-actions", () => ({ uploadPhonePhoto: mocks.upload }));

import { POST } from "./route";

const request = () => new Request("https://example.test/api/onboarding/photo-handoff/synthetic-token", { method: "POST", body: new Blob(["image"], { type: "image/jpeg" }) });
const params = { params: Promise.resolve({ token: "synthetic-token" }) };

describe("photo upload mutation API with effective Campus Lead identity", () => {
  beforeEach(() => {
    mocks.requestIdentity.mockReset();
    mocks.upload.mockReset().mockResolvedValue({ success: true });
  });

  it("rejects a signed impersonated Lead before reading the upload or calling the writer", async () => {
    mocks.requestIdentity.mockResolvedValue({ isImpersonating: true, effectiveIdentity: { roles: ["campus_lead"] } });
    const response = await POST(request(), params);
    expect(response.status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("preserves ordinary authorized upload processing", async () => {
    mocks.requestIdentity.mockResolvedValue({ isImpersonating: false, effectiveIdentity: { roles: ["campus_lead"] } });
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledOnce();
  });
});
