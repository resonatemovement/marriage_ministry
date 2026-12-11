import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc }) }));
vi.mock("./view-as-scope", () => ({ isCaseSessionInImpersonatedCounselorScope: vi.fn(async () => true) }));

import { getAuthorizedCounselorMaterialPdfPages, getCaseSessionCounselorMaterialSnapshot } from "./counselor-material-query";

const pages = [{ id: "page-one", title: "Private page", richTextContent: { type: "doc", content: [{ type: "paragraph" }] } }];

describe("Counselor Material snapshot query", () => {
  beforeEach(() => rpc.mockReset());

  it("loads only the immutable case-session snapshot through the case-authorized RPC", async () => {
    rpc.mockResolvedValueOnce({ data: { sourceVersionId: "published-version", capturedAt: "2026-12-03T12:00:00Z", pages }, error: null });
    const snapshot = await getCaseSessionCounselorMaterialSnapshot("case-session-id");
    expect(rpc).toHaveBeenCalledWith("get_case_session_counselor_material_snapshot", { target_case_session_id: "case-session-id" });
    expect(snapshot?.pages).toEqual(pages);
    expect(rpc.mock.calls).toHaveLength(1);
  });

  it("returns no private PDF pages when there is no snapshot or the database denies access", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await getAuthorizedCounselorMaterialPdfPages("case-session-id")).toBeNull();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect(await getAuthorizedCounselorMaterialPdfPages("case-session-id")).toBeNull();
  });
});
