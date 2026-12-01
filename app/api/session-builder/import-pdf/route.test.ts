import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAccess, extract } = vi.hoisted(() => ({ requireAccess: vi.fn(), extract: vi.fn() }));
vi.mock("@/features/session-builder/access", () => ({ requireSessionBuilderAccess: requireAccess }));
vi.mock("@/features/session-builder/pdf-import/extract", () => ({ extractSessionMaterialPdf: extract }));

import { POST } from "./route";

function upload(file = new File(["%PDF-1.7 synthetic"], "handout.pdf", { type: "application/pdf" })) {
  const form = new FormData(); form.set("file", file);
  return new Request("http://localhost/api/session-builder/import-pdf", { method: "POST", body: form });
}

describe("Session Material PDF import endpoint", () => {
  beforeEach(() => { requireAccess.mockReset().mockResolvedValue({}); extract.mockReset(); });

  it("requires an authorized Session Builder role before parsing the uploaded PDF", async () => {
    const error = new Error("unauthorized"); requireAccess.mockRejectedValueOnce(error);
    await expect(POST(upload())).rejects.toThrow("unauthorized");
    expect(extract).not.toHaveBeenCalled();
  });

  it("returns parsed draft content privately without storing or publishing the upload", async () => {
    const analysis = { pageCount: 1, pages: [{ id: "section", title: "Introduction", sourcePages: [1], content: { type: "doc", content: [] }, warnings: [], needsReview: false }], warnings: [] };
    extract.mockResolvedValueOnce(analysis);
    const response = await POST(upload());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual(analysis);
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it("rejects oversized input and reports scanned PDFs without pretending text was extracted", async () => {
    const oversized = new File([new Uint8Array(15 * 1024 * 1024 + 1)], "large.pdf", { type: "application/pdf" });
    expect((await POST(upload(oversized))).status).toBe(413);
    extract.mockRejectedValueOnce(new Error("PDF_NO_EXTRACTABLE_TEXT:1,3"));
    const response = await POST(upload());
    expect(response.status).toBe(422);
    expect((await response.json()).error).toContain("scanned or image-only PDF");
    expect(requireAccess).toHaveBeenCalledTimes(2);
  });
});
