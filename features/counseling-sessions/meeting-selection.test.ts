import { describe, expect, it } from "vitest";
import { nextUpcomingMeeting } from "./meeting-selection";

describe("next upcoming meeting selection", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");

  it("skips a cancelled meeting and selects the nearest remaining scheduled meeting", () => {
    const later = { startsAt: "2027-01-04T18:00:00Z", completedAt: null, cancelledAt: null, id: "later" };
    const next = { startsAt: "2027-01-03T18:00:00Z", completedAt: null, cancelledAt: null, id: "next" };
    const cancelled = { startsAt: "2027-01-02T18:00:00Z", completedAt: null, cancelledAt: "2026-12-28T19:37:30Z", id: "cancelled" };

    expect(nextUpcomingMeeting([later, cancelled, next], now)).toBe(next);
  });

  it("returns no upcoming meeting when only cancelled or completed meetings remain", () => {
    expect(nextUpcomingMeeting([
      { startsAt: "2027-01-02T18:00:00Z", completedAt: null, cancelledAt: "2026-12-28T19:37:30Z" },
      { startsAt: "2027-01-03T18:00:00Z", completedAt: "2027-01-03T19:00:00Z", cancelledAt: null },
    ], now)).toBeNull();
  });
});
