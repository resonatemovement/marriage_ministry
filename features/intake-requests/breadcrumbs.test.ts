import { describe, expect, it } from "vitest";
import { intakeDetailBreadcrumbs, intakeDetailHref } from "./breadcrumbs";

describe("Intake Request detail breadcrumbs", () => {
  it("defaults direct URLs to Intake Requests", () => {
    expect(intakeDetailBreadcrumbs("Jordan & Casey")).toEqual([{ label: "Intake Requests", href: "/intake-requests" }, { label: "Jordan & Casey", current: true }]);
  });

  it("preserves Intake list filters and Dashboard origin", () => {
    expect(intakeDetailBreadcrumbs("Jordan & Casey", "/intake-requests?view=added&q=Jordan&campusId=one")[0]).toEqual({ label: "Intake Requests", href: "/intake-requests?view=added&q=Jordan&campusId=one" });
    expect(intakeDetailBreadcrumbs("Jordan & Casey", "/dashboard")[0]).toEqual({ label: "Dashboard", href: "/dashboard" });
  });

  it("preserves People detail and list context", () => {
    const href = "/people/11111111-1111-4111-8111-111111111111?returnTo=%2Fpeople%3Ffilter%3Dcouples";
    expect(intakeDetailBreadcrumbs("Jordan & Casey", href)).toEqual([{ label: "People & Teams", href: "/people?filter=couples" }, { label: "Jordan & Casey", href }, { label: "Intake Request", current: true }]);
    expect(intakeDetailHref("request-1", href)).toContain("?returnTo=");
  });

  it("rejects external and unrelated return destinations", () => {
    for (const value of ["https://example.com/people", "//example.com/dashboard", "/settings", "/people/not-a-uuid", "/dashboard#fragment"]) expect(intakeDetailBreadcrumbs("Jordan & Casey", value)[0]?.href).toBe("/intake-requests");
  });
});
