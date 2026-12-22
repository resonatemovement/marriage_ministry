import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: () => null }));

import { CampusTeamCountTiles } from "./campus-team-count-tiles";
import type { TeamDirectoryRow } from "./oversight-queries";

const teams: TeamDirectoryRow[] = [
  { team_id: "coach-1", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 0, active_members: [], pending_invitations: [] },
  { team_id: "coach-1", team_type: "coach_team", campus_id: "campus-a", team_name: "Coach Team", active_member_count: 0, active_members: [], pending_invitations: [] },
  { team_id: "counselor-1", team_type: "counselor_team", campus_id: "campus-b", team_name: "Counselor Team", active_member_count: 0, active_members: [], pending_invitations: [] },
];

describe("Campus Lead Dashboard campus tiles", () => {
  it("shows three responsive clickable tiles with deduplicated team counts and unfiltered Couple directory navigation", () => {
    const markup = renderToStaticMarkup(createElement(CampusTeamCountTiles, { teams, coupleCount: 3 }));
    expect(markup).toContain('aria-label="View Coach Teams: 1"');
    expect(markup).toContain('aria-label="View Counselor Teams: 1"');
    expect(markup).toContain('href="/people?filter=coaches&amp;campusId="');
    expect(markup).toContain('href="/people?filter=counselors&amp;campusId="');
    expect(markup).toContain('href="/people?filter=couples&amp;campusId="');
    expect(markup).not.toContain("caseStatus=");
    expect(markup).toContain('aria-label="View Couples: 3"');
    expect(markup).toContain("sm:grid-cols-3");
  });

  it("preserves zero counts and links for empty authorized directories", () => {
    const markup = renderToStaticMarkup(createElement(CampusTeamCountTiles, { teams: [], coupleCount: 0 }));
    expect(markup).toContain('aria-label="View Coach Teams: 0"');
    expect(markup).toContain('aria-label="View Counselor Teams: 0"');
    expect(markup).toContain('aria-label="View Couples: 0"');
  });
});
