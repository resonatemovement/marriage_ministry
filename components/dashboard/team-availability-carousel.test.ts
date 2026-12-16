import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeamAvailabilityCarousel } from "./team-availability-carousel";

const team = { id: "team-id", name: "Fremont Counselor Team", role: "Counselor" as const, campus: "Fremont", acceptingNewCouples: true, coupleCount: 0 };

describe("Team Availability carousel", () => {
  it("shows a linked available team and hides navigation for a single item", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityCarousel, { teams: [team], campusLeadDirectory: true }));
    expect(html).toContain("Team Availability");
    expect(html).toContain("Fremont Counselor Team");
    expect(html).toContain("Counselor");
    expect(html).toContain("Fremont");
    expect(html).toContain("Accepting New Couples");
    expect(html).toContain("0 Couples");
    expect(html).toContain('aria-label="View eligible Counselor Teams"');
    expect(html).toContain("View Counselor Teams</a>");
    expect(html).toContain('href="/people?filter=counselors&amp;availability=available"');
    expect(html).toContain('class="text-sm font-semibold text-brand-primary hover:underline"');
    expect(html).not.toContain("Next available team");
  });

  it("shows a clear empty state without carousel controls", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityCarousel, { teams: [] }));
    expect(html).toContain("No active teams are currently accepting new Couples.");
    expect(html).not.toContain("Next available team");
  });

  it("keeps zero-count Campus Lead eligibility directories clickable", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityCarousel, { teams: [], campusLeadDirectory: true }));
    expect(html).toContain('href="/people?filter=coaches&amp;availability=available"');
    expect(html).toContain('href="/people?filter=counselors&amp;availability=available"');
  });

  it("preserves the Admin detail and View All routes", () => {
    const html = renderToStaticMarkup(createElement(TeamAvailabilityCarousel, { teams: [team] }));
    expect(html).toContain('href="/dashboard/team-availability"');
    expect(html).toContain('href="/people/team-id?from=team-availability&amp;returnTo=%2Fdashboard%2Fteam-availability"');
  });
});
