import { describe, expect, it } from "vitest";

import { nextViewAsSearchQuery, normalizeViewAsSearchQuery } from "./view-as-user";

describe("View as User explicit search state", () => {
  it("normalizes submitted whitespace without changing the draft until submission", () => {
    expect(normalizeViewAsSearchQuery("  Gina   Jacobs ")).toBe("Gina Jacobs");
  });

  it("returns a new committed query only when an explicit submission changes it", () => {
    expect(nextViewAsSearchQuery("Gina", "")).toBe("Gina");
    expect(nextViewAsSearchQuery(" Gina   Jacobs ", "Gina")).toBe("Gina Jacobs");
    expect(nextViewAsSearchQuery(" Gina ", "Gina")).toBeNull();
  });

  it("uses an empty submitted query to restore the default state", () => {
    expect(nextViewAsSearchQuery("   ", "Gina")).toBe("");
  });
});
