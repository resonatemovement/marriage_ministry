import { describe, expect, it, vi } from "vitest";

const { requireSessionBuilderAccess, rpc } = vi.hoisted(() => ({
  requireSessionBuilderAccess: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("./access", () => ({ requireSessionBuilderAccess }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { getCounselorMaterialDraft, saveCounselorMaterialDraft } from "./counselor-material-actions";

describe("Counselor Material Admin actions", () => {
  it("allows Admin/Super Admin and uses only the separate Counselor Material RPCs", async () => {
    requireSessionBuilderAccess.mockResolvedValue({ identity: { roles: ["admin"] } });
    rpc.mockResolvedValue({ data: { draftId: null, draftVersionNumber: null, publishedVersionNumber: null, pages: [], publishedPages: [] }, error: null });

    await expect(getCounselorMaterialDraft("session-id")).resolves.toMatchObject({ pages: [], publishedPages: [], publishedVersionNumber: null });
    expect(rpc).toHaveBeenCalledWith("get_counselor_material_draft", { target_session_id: "session-id" });
  });

  it.each([["author"], ["counselor"], ["couple"], ["admin", "couple"]])("rejects roles without explicit non-Couple Admin authority (%s)", async (role: string, ...additionalRoles: string[]) => {
    const roles = [role, ...additionalRoles];
    requireSessionBuilderAccess.mockResolvedValue({ identity: { roles } });
    rpc.mockClear();

    await expect(getCounselorMaterialDraft("session-id")).rejects.toThrow("Counselor Material is unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends only the expected draft, pages, and publish intent to the protected save RPC", async () => {
    requireSessionBuilderAccess.mockResolvedValue({ identity: { roles: ["super_admin"] } });
    rpc.mockResolvedValue({ data: { draftId: "draft-id", draftVersionNumber: 1, publishedVersionNumber: null, pages: [], publishedPages: [] }, error: null });

    await saveCounselorMaterialDraft("session-id", "draft-id", [], false);
    expect(rpc).toHaveBeenCalledWith("save_counselor_material_draft", {
      target_session_id: "session-id", target_expected_draft_id: "draft-id", target_pages: [], publish_draft: false,
    });
  });

  it("preserves allowlisted color marks through Counselor Material draft save and returned state", async () => {
    requireSessionBuilderAccess.mockResolvedValue({ identity: { roles: ["admin"] } });
    const richTextContent = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Counselor guidance", marks: [
      { type: "textColor", attrs: { color: "clay" } }, { type: "italic" },
    ] }] }] };
    const page = { id: "page-id", title: "Guidance", richTextContent };
    rpc.mockResolvedValue({ data: { draftId: "draft-id", draftVersionNumber: 1, publishedVersionNumber: null, pages: [page], publishedPages: [] }, error: null });

    await expect(saveCounselorMaterialDraft("session-id", null, [page], false)).resolves.toMatchObject({ state: { pages: [page] } });
    expect(rpc).toHaveBeenCalledWith("save_counselor_material_draft", {
      target_session_id: "session-id", target_expected_draft_id: null,
      target_pages: [{ id: "page-id", title: "Guidance", richTextContent }], publish_draft: false,
    });
  });

  it("returns the no-unpublished-changes RPC rejection as a clear validation response", async () => {
    requireSessionBuilderAccess.mockResolvedValue({ identity: { roles: ["admin"] } });
    rpc.mockResolvedValue({ data: null, error: { message: "Counselor Material has no unpublished changes." } });

    await expect(saveCounselorMaterialDraft("session-id", "draft-id", [], true)).resolves.toEqual({
      error: "Counselor Material has no unpublished changes.", errorKind: "validation",
    });
  });
});
