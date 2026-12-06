import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), context: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ rpc: mocks.rpc })) }));
vi.mock("./view-as-context", () => ({ getTrustedViewAsContext: mocks.context }));

import { getViewAsCoupleSessionMaterial, getViewAsCoupleSessionMaterialsSessions } from "./view-as-couple-session-material";

const coupleContext = {
  actorProfileId: "real-super-admin",
  subjectProfileId: "selected-couple-member",
  workspace: "couple",
  readOnly: true,
  expiresAt: "2026-12-06T21:00:00.000Z",
};
const resource = {
  id: "pinned-resource",
  title: "Session handout",
  description: "A pinned handout.",
  category: "document",
  archivedAt: null,
  createdAt: "",
  updatedAt: "",
  canManage: false,
  currentVersion: { originalFilename: "handout.pdf", mimeType: "application/pdf", sizeBytes: 1024, uploadedAt: "2026-01-01T00:00:00.000Z" },
  previewUrl: null,
};
const material = {
  session: { id: "b2d610e3-4597-43b4-bd68-53e050eb74d1", actualSequence: 1, number: 2, title: "Session Two", status: "active", caseCompleted: false },
  materials: [
    { key: "pinned-page", persistedId: "pinned-page", blockType: "rich_text", title: "Welcome", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Released content." }] }] }, url: null, description: null, resourceId: null, resourceVersionId: null, resourceCategory: null, resource: null },
    { key: "pinned-resource-block", persistedId: "pinned-resource-block", blockType: "library_resource", title: "Session handout", richTextContent: null, url: null, description: "A pinned handout.", resourceId: "pinned-resource", resourceVersionId: "pinned-version", resourceCategory: "document", resource },
  ],
};

describe("View As Couple Session Material read foundation", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.context.mockReset();
  });

  it("lists only Sessions returned by the subject-scoped RPC and does not accept a subject or case id", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    const sessions = [{ id: "b2d610e3-4597-43b4-bd68-53e050eb74d1", actualSequence: 1, number: 2, title: "Session Two", status: "active" }];
    mocks.rpc.mockResolvedValue({ data: sessions, error: null });

    await expect(getViewAsCoupleSessionMaterialsSessions()).resolves.toEqual(sessions);
    expect(mocks.rpc).toHaveBeenCalledWith("get_view_as_couple_session_material_sessions");
    expect(mocks.rpc.mock.calls[0]).toHaveLength(1);
  });

  it("loads immutable snapshot content for a session selector without trusting it as authorization", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({ data: material, error: null });

    await expect(getViewAsCoupleSessionMaterial("b2d610e3-4597-43b4-bd68-53e050eb74d1")).resolves.toMatchObject({
      ...material,
      materials: material.materials.map((block) => ({ ...block, url: block.url ?? "", description: block.description ?? "" })),
    });
    expect(mocks.rpc).toHaveBeenCalledWith("get_view_as_couple_session_material", { target_case_session_id: "b2d610e3-4597-43b4-bd68-53e050eb74d1" });
  });

  it("returns no data and does not call data RPCs for absent, expired, or non-Couple context", async () => {
    mocks.context.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...coupleContext, workspace: "counselor" });
    await expect(getViewAsCoupleSessionMaterialsSessions()).resolves.toBeNull();
    await expect(getViewAsCoupleSessionMaterial("b2d610e3-4597-43b4-bd68-53e050eb74d1")).resolves.toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns no session list when the database refuses to resolve a safe Couple case", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(getViewAsCoupleSessionMaterialsSessions()).resolves.toBeNull();
  });

  it("rejects malformed selectors, malformed/ambiguous responses, and RPC errors", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    await expect(getViewAsCoupleSessionMaterial("not-a-session-id")).resolves.toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.rpc.mockResolvedValueOnce({ data: [{ id: "x", status: "draft" }], error: null });
    await expect(getViewAsCoupleSessionMaterialsSessions()).rejects.toThrow("could not be verified");

    mocks.rpc.mockResolvedValueOnce({ data: { ...material, materials: [{ ...material.materials[0], blockType: "counselor_material" }] }, error: null });
    await expect(getViewAsCoupleSessionMaterial("b2d610e3-4597-43b4-bd68-53e050eb74d1")).rejects.toThrow("could not be verified");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "private SQL error" } });
    await expect(getViewAsCoupleSessionMaterial("b2d610e3-4597-43b4-bd68-53e050eb74d1")).rejects.toThrow("could not be loaded");
  });

  it("does not expose resource URLs, storage paths, or capabilities in returned snapshot data", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({ data: { ...material, materials: material.materials.map((block) => ({ ...block, resource: block.resource ? { ...block.resource, previewUrl: null, storagePath: "must-not-escape" } : null })) }, error: null });

    const result = await getViewAsCoupleSessionMaterial("b2d610e3-4597-43b4-bd68-53e050eb74d1");
    expect(JSON.stringify(result)).not.toContain("must-not-escape");
    expect(JSON.stringify(result)).not.toContain("signedUrl");
    expect(result?.materials[1]?.resource?.previewUrl).toBeNull();
    expect(result?.materials[1]?.resource?.canManage).toBe(false);
  });
});
