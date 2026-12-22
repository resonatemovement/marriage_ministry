import { createElement } from "react";
import { vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { welcomeContent, type WelcomeRole } from "./welcome-content";
import { noCasesGuidance } from "./availability-guidance";
import { WelcomeExperience } from "./welcome-experience";
import { eligibleWelcomeRole } from "./welcome-eligibility";

const roles: WelcomeRole[] = ["super_admin", "admin", "campus_lead", "coach", "counselor", "couple", "author"];

describe("welcome experience", () => {
  it.each(roles)("provides personalized role steps for %s", (role) => {
    const content = welcomeContent(role);
    expect(content.title.length).toBeGreaterThan(0);
    expect(content.intro.length).toBeGreaterThan(0);
    expect(content.nextSteps.length).toBeGreaterThan(0);
  });
  it("renders a personalized heading, reference, and right aligned dismissal action", () => {
    const markup = renderToStaticMarkup(createElement(WelcomeExperience, { firstName: "Amina", role: "couple" }));
    expect(markup).toContain("Welcome to Resonate, Amina");
    expect(markup).toContain("1 Thessalonians 5:11 (ESV)");
    expect(markup).toContain("Get Started");
    expect(markup).toContain("justify-end");
    expect(markup).toContain("text-left");
    expect(markup).toContain("mx-auto size-9");
  });
  it("gives accurate warm guidance for team assignment states", () => {
    expect(noCasesGuidance("coach", false)).toContain("not currently accepting");
    expect(noCasesGuidance("coach", true)).toContain("accepting new Couple assignments");
    expect(noCasesGuidance("counselor", false)).toContain("not currently accepting");
    expect(noCasesGuidance("counselor", true)).toContain("accepting new Couple assignments");
    expect(noCasesGuidance("counselor")).toContain("No active counseling cases");
    expect(noCasesGuidance("campus_lead")).toContain("assigned campuses");
  });
  it.each([
    ["admin", "admin"], ["admin", "super_admin"], ["campus_lead", "campus_lead"],
    ["coach", "coach"], ["counselor", "counselor"], ["couple", "couple"],
  ] as const)("selects the %s welcome for the %s role after completed onboarding", (workspace, role) => {
    expect(eligibleWelcomeRole({ active: true, onboardingCompletedAt: "2026-12-18T00:00:00Z", roles: [role], dismissed: false }, workspace)).toBe(role);
  });
  it("does not show first-login content before completion, when dismissed, or outside the active workspace", () => {
    const completed = { active: true, onboardingCompletedAt: "2026-12-18T00:00:00Z", roles: ["coach"], dismissed: false };
    expect(eligibleWelcomeRole({ ...completed, onboardingCompletedAt: null }, "coach")).toBeNull();
    expect(eligibleWelcomeRole({ ...completed, active: false }, "coach")).toBeNull();
    expect(eligibleWelcomeRole({ ...completed, dismissed: true }, "coach")).toBeNull();
    expect(eligibleWelcomeRole(completed, "counselor")).toBeNull();
  });
});
