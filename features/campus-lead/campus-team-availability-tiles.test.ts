import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CampusTeamAvailabilityTiles } from "./campus-team-availability-tiles";

describe("Campus Lead Team Availability tiles", () => {
  it("shows equal Coach and Counselor counts including zero with eligible-directory links", () => {
    const html = renderToStaticMarkup(createElement(CampusTeamAvailabilityTiles, { teams: [
      { id: "coach-a", name: "Coach A", role: "Coach", campus: "A", acceptingNewCouples: true, coupleCount: 0 },
      { id: "coach-b", name: "Coach B", role: "Coach", campus: "B", acceptingNewCouples: true, coupleCount: 0 },
    ] }));

    expect(html).toContain("Team Availability");
    expect(html).toContain("2</span><span class=");
    expect(html).toContain("Coach Teams</span>");
    expect(html).toContain("0</span><span class=");
    expect(html).toContain("Counselor Teams</span>");
    expect(html).toContain('href="/people?filter=coaches&amp;availability=available"');
    expect(html).toContain('href="/people?filter=counselors&amp;availability=available"');
    expect(html).toContain('aria-label="View eligible Coach Teams: 2"');
    expect(html).toContain('aria-label="View eligible Counselor Teams: 0"');
    expect(html.match(/<svg/g)).toHaveLength(4);
    expect(html).toContain("sm:grid-cols-2");
  });

  it("fails closed with an unavailable state when availability data fails", () => {
    const html = renderToStaticMarkup(createElement(CampusTeamAvailabilityTiles, { teams: null, error: true }));
    expect(html).toContain("Team Availability is temporarily unavailable.");
    expect(html).not.toContain("/people?filter=coaches");
  });
});
