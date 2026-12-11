import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const bannerSource = readFileSync(new URL("./view-as-banner.tsx", import.meta.url), "utf8");
const shellSource = readFileSync(new URL("../navigation/workspace-shell.tsx", import.meta.url), "utf8");
const sidebarSource = readFileSync(new URL("../navigation/app-sidebar.tsx", import.meta.url), "utf8");

describe("View as User banner boundary", () => {
  it("renders the viewed identity, read-only notice, and accessible exit action", () => {
    expect(bannerSource).toContain("Viewing as {subjectDisplayName}");
    expect(bannerSource).toContain("Signed in as {actorDisplayName}");
    expect(bannerSource).toContain("Read-only mode · Super Admin assistance");
    expect(bannerSource).toContain("End Impersonation");
    expect(bannerSource).toContain("action={endViewAsUser}");
    expect(bannerSource).toContain('role="status"');
    expect(bannerSource).toContain("focus-visible:");
  });

  it("renders only from the server-resolved impersonation flag", () => {
    expect(shellSource).toContain("identity.isImpersonating ? <ViewAsBanner");
    expect(shellSource.indexOf("<ViewAsBanner")).toBeLessThan(shellSource.indexOf("<AppSidebar"));
    expect(shellSource).toContain("isImpersonating={identity.isImpersonating}");
    expect(bannerSource).toContain("min-h-12 w-full");
    expect(bannerSource).toContain("sticky top-0 z-50");
    expect(bannerSource).toContain("flex-wrap");
    expect(sidebarSource).toContain('isImpersonating ? "lg:top-12 lg:bottom-0" : "lg:inset-y-0"');
    expect(sidebarSource).toContain("lg:flex lg:w-64 lg:flex-col");
    expect(sidebarSource).toContain("lg:min-h-0 lg:flex-1 lg:overflow-y-auto");
    expect(sidebarSource).toContain("sm:flex sm:overflow-x-auto lg:block");
    expect(sidebarSource).toContain("shrink-0 border-t border-sidebar-border p-4 lg:mt-auto");
    expect(sidebarSource).not.toContain("lg:absolute lg:inset-x-0 lg:bottom-0");
  });

  it("keeps non-impersonating sidebar geometry unchanged and banner controls responsive", () => {
    expect(sidebarSource).toContain("isImpersonating = false");
    expect(sidebarSource).toContain('"lg:inset-y-0"');
    expect(bannerSource).toContain("sm:px-6");
    expect(bannerSource).toContain("shrink-0");
    expect(bannerSource).toContain("focus-visible:");
  });

  it("uses the shared soft blue impersonation palette without role-specific colors", () => {
    expect(bannerSource).toContain("bg-[#E4F1FA]");
    expect(bannerSource).toContain("text-[#234F78]");
    expect(bannerSource).toContain("text-[#416683]");
    expect(bannerSource).toContain("hover:bg-[#D3E8F6]");
    expect(bannerSource).toContain("focus-visible:bg-[#D3E8F6]");
    expect(bannerSource).not.toMatch(/amber|yellow/i);
  });
});
