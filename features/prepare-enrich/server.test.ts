import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCoupleReadContext: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  maybeSingle: vi.fn(),
  from: vi.fn(),
  counselorCaseAllowed: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAuthenticatedIdentity: vi.fn() }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createServerSupabaseClient }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: vi.fn() }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: vi.fn() }));
vi.mock("@/features/couple-workspace/read-context", () => ({ getCoupleReadContext: mocks.getCoupleReadContext }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ isCaseInImpersonatedCounselorScope: mocks.counselorCaseAllowed }));
vi.mock("@/features/resource-library/policy", () => ({ sanitizeResourceFilename: vi.fn((value: string) => value), validateResourceFile: vi.fn() }));

import { getCounselorPrepareEnrichDocument, getCouplePrepareEnrichDocument, getOptionalCouplePrepareEnrichDocument, signedCounselorPrepareEnrichAccess } from "./server";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockReturnValue({
    select: () => ({
      eq: () => ({
        eq: () => ({ maybeSingle: mocks.maybeSingle }),
      }),
    }),
  });
  mocks.createServerSupabaseClient.mockResolvedValue({ from: mocks.from });
  mocks.getCoupleReadContext.mockResolvedValue({ caseId: "case-1", client: { from: mocks.from }, isImpersonating: true, profileId: "profile-1" });
  mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  mocks.counselorCaseAllowed.mockResolvedValue(true);
});

describe("Couple Prepare & Enrich dashboard reads", () => {
  it("returns an available Couple document without changing its authorization context", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { id: "document-1", document_slot: "couple", file_name: "couple.pdf", content_type: "application/pdf", size_bytes: 12 }, error: null });

    await expect(getOptionalCouplePrepareEnrichDocument("profile-1")).resolves.toEqual({
      document: { id: "document-1", slot: "couple", fileName: "couple.pdf", contentType: "application/pdf", sizeBytes: 12 },
      unavailable: false,
    });
    expect(mocks.createServerSupabaseClient).toHaveBeenCalledTimes(1);
  });

  it("preserves the ordinary Couple authenticated client", async () => {
    mocks.getCoupleReadContext.mockResolvedValueOnce({ caseId: "case-1", client: { from: mocks.from }, isImpersonating: false, profileId: "profile-1" });

    await expect(getOptionalCouplePrepareEnrichDocument("profile-1")).resolves.toEqual({ document: null, unavailable: false });
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("returns an explicit unavailable state for a non-authorization document query failure", async () => {
    const error = { code: "PGRST116", message: "document lookup unavailable" };
    mocks.maybeSingle.mockResolvedValue({ data: null, error });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getOptionalCouplePrepareEnrichDocument("profile-1")).resolves.toEqual({ document: null, unavailable: true });
    expect(errorSpy).toHaveBeenCalledWith("[Prepare & Enrich] Couple document query failed", "code=PGRST116", "message=document lookup unavailable");
    errorSpy.mockRestore();
  });

  it("does not convert authorization failures into an empty document state", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied" } });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getOptionalCouplePrepareEnrichDocument("profile-1")).rejects.toThrow("authorization failed");
    await expect(getCouplePrepareEnrichDocument("profile-1")).rejects.toThrow("authorization failed");
    errorSpy.mockRestore();
  });
});

describe("Counselor Prepare & Enrich reads during View As", () => {
  it("fails closed before reading or signing a document outside the selected Counselor scope", async () => {
    mocks.counselorCaseAllowed.mockResolvedValue(false);

    await expect(getCounselorPrepareEnrichDocument("case-b")).resolves.toBeNull();
    await expect(signedCounselorPrepareEnrichAccess("case-b")).rejects.toThrow("Document unavailable");
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
  });
});
