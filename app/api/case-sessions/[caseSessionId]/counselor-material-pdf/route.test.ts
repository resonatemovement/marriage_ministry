import { beforeEach, describe, expect, it, vi } from "vitest";

const snapshot = vi.hoisted(() => vi.fn());
const pdf = vi.hoisted(() => vi.fn());
vi.mock("@/features/counseling-sessions/counselor-material-query", () => ({ getAuthorizedCounselorMaterialPdfPages: snapshot }));
vi.mock("@/features/session-materials-export/pdf", () => ({ buildCounselorMaterialPdf: pdf }));

import { GET } from "./route";

const caseSessionId = "8ce4f24e-f644-47bc-bde8-1860e53af28b";
const pages = [{ id: "immutable-page", title: "Private staff notes", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Authorized counselor guidance" }] }] } }];

describe("Counselor Material PDF endpoint", () => {
  beforeEach(() => { snapshot.mockReset(); pdf.mockReset(); process.env.APP_URL = "https://app.example"; });

  it.each(["counselor", "couple", "unauthorized staff"]) ("does not generate a PDF when the secured snapshot RPC denies %s", async () => {
    snapshot.mockResolvedValueOnce(null);
    const response = await GET(new Request(`https://app.example/api/case-sessions/${caseSessionId}/counselor-material-pdf`), { params: Promise.resolve({ caseSessionId }) });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(pdf).not.toHaveBeenCalled();
  });

  it("returns the same private, non-cacheable snapshot PDF for preview and download", async () => {
    const generated = { bytes: Buffer.from("%PDF-private-counselor-material"), filename: "Counselor Material.pdf" };
    snapshot.mockResolvedValue(pages);
    pdf.mockResolvedValue(generated);
    const request = (query: string) => GET(new Request(`https://app.example/api/case-sessions/${caseSessionId}/counselor-material-pdf${query}`), { params: Promise.resolve({ caseSessionId }) });
    const preview = await request("");
    const download = await request("?download=1");

    expect(snapshot).toHaveBeenCalledWith(caseSessionId);
    expect(pdf).toHaveBeenCalledWith(pages, "https://app.example");
    expect(await preview.arrayBuffer()).toEqual(await download.arrayBuffer());
    expect(preview.headers.get("content-disposition")).toContain("inline;");
    expect(download.headers.get("content-disposition")).toContain("attachment;");
    expect(preview.headers.get("cache-control")).toContain("no-store");
    expect(preview.headers.get("vary")).toBe("Cookie");
    expect(preview.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("hides malformed target identifiers and internal PDF errors", async () => {
    const malformed = await GET(new Request("https://app.example/api/case-sessions/not-a-uuid/counselor-material-pdf"), { params: Promise.resolve({ caseSessionId: "not-a-uuid" }) });
    expect(malformed.status).toBe(404);
    expect(snapshot).not.toHaveBeenCalled();

    snapshot.mockResolvedValueOnce(pages);
    pdf.mockRejectedValueOnce(new Error("private Rich Text content detail"));
    const failed = await GET(new Request(`https://app.example/api/case-sessions/${caseSessionId}/counselor-material-pdf`), { params: Promise.resolve({ caseSessionId }) });
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("private Rich Text content detail");
    expect(failed.headers.get("cache-control")).toContain("no-store");
  });
});
