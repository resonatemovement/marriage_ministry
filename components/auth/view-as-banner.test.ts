import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const bannerSource = readFileSync(new URL("./view-as-banner.tsx", import.meta.url), "utf8");
const shellSource = readFileSync(new URL("../navigation/workspace-shell.tsx", import.meta.url), "utf8");

describe("View as User Stage 2 banner boundary", () => {
  it("renders the viewed identity, read-only notice, and accessible exit action", () => {
    expect(bannerSource).toContain("Viewing as {session.subjectDisplayName}");
    expect(bannerSource).toContain('status: "active"');
    expect(bannerSource).toContain('session.status !== "active"');
    expect(bannerSource).toContain("Read-only mode · Super Admin assistance");
    expect(bannerSource).toContain("Exit View");
    expect(bannerSource).toContain('role="status"');
    expect(bannerSource).toContain("focus-visible:");
  });

  it("does not render a browser-controlled banner in the live workspace shell", () => {
    expect(shellSource).not.toContain("ViewAsBanner");
  });
});
