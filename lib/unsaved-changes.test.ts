import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { appNavigationDestination, UnsavedChangesRegistry, unsavedChangesDialog } from "./unsaved-changes";

const currentHref = "https://resonate.example/settings";

describe("application unsaved-change navigation targets", () => {
  it("returns same-origin destinations including query and hash", () => {
    expect(appNavigationDestination({ currentHref, href: "/people?tab=couples#list" })).toBe("/people?tab=couples#list");
  });

  it.each([
    ["external links", { href: "https://example.com" }],
    ["new tabs", { href: "/people", target: "_blank" }],
    ["downloads", { href: "/report.pdf", download: true }],
    ["modifier clicks", { href: "/people", metaKey: true }],
    ["non-primary clicks", { href: "/people", button: 1 }],
    ["the current location", { href: currentHref }],
  ])("ignores %s", (_, input) => expect(appNavigationDestination({ currentHref, ...input })).toBeNull());
});

describe("shared unsaved-change state", () => {
  it("tracks independent editing sections until each is saved or reverted", () => {
    const registry = new UnsavedChangesRegistry();
    registry.register("session-material", true);
    registry.register("homework", true);
    expect(registry.count).toBe(2);
    registry.register("session-material", false);
    expect(registry.hasChanges).toBe(true);
    registry.register("homework", false);
    expect(registry.hasChanges).toBe(false);
  });

  it("uses the approved shared confirmation copy", () => {
    expect(unsavedChangesDialog).toEqual({
      title: "Unsaved Changes",
      message: "You have unsaved changes. If you leave this page, your changes will be lost.",
      stay: "Stay on Page",
      discard: "Discard Changes",
    });
  });

  it("centralizes SPA link interception and native refresh/close protection", () => {
    const source = readFileSync("components/unsaved-changes-provider.tsx", "utf8");
    expect(source).toContain('window.addEventListener("beforeunload", warnBeforeUnload)');
    expect(source).toContain('document.addEventListener("click", guardLinkNavigation, true)');
    expect(source).toContain("event.preventDefault()");
    expect(source).toContain("event.stopPropagation()");
    expect(source).toContain("pendingAction.current = navigate");
    expect(source).not.toContain("history.pushState");
  });
});
