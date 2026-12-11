import { beforeEach, describe, expect, it, vi } from "vitest";

const signedCouplePrepareEnrichAccess = vi.hoisted(() => vi.fn());

vi.mock("@/features/prepare-enrich/server", () => ({ signedCouplePrepareEnrichAccess }));

import { GET } from "./route";

describe("Couple Prepare & Enrich route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redirects to the authorized document when it exists", async () => {
    signedCouplePrepareEnrichAccess.mockResolvedValue({ signedUrl: "https://storage.example/couple.pdf" });

    const response = await GET(new Request("http://localhost:3000/workspace/prepare-enrich"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://storage.example/couple.pdf");
  });

  it("returns to the Couple dashboard with an unavailable state when the document cannot be opened", async () => {
    signedCouplePrepareEnrichAccess.mockRejectedValue(new Error("Prepare & Enrich document is unavailable"));

    const response = await GET(new Request("http://localhost:3000/workspace/prepare-enrich"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/workspace?prepareEnrichError=1");
  });
});
