import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const { unoptimized, ...imageProps } = props; void unoptimized; return createElement("img", imageProps); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));

import { sessionCardState } from "./model";
import type { CounselingSessionCard } from "./queries";
import { SessionsWorkspace } from "./sessions-workspace";

const card: CounselingSessionCard = {
  caseId: "case-1", coupleId: "couple-1", coupleName: "John Smith & Stacy Miller", status: "matched",
  partners: [
    { id: "john", name: "John Smith", photoUrl: "https://example.test/john.jpg" },
    { id: "stacy", name: "Stacy Miller", photoUrl: "https://example.test/stacy.jpg" },
  ],
  state: sessionCardState("matched", [{ id: "session-1", number: 1, title: "Connection", isFinal: false }], [], []),
  publishedSessions: [{ id: "session-1", number: 1, title: "Connection", isFinal: false }],
  team: { campusLead: null, coach: { id: "coach-team", name: "Coach Team" }, counselor: null },
  homework: null,
  materialSessions: [],
  homeworkSessions: [],
};

describe("SessionsWorkspace", () => {
  it("shows assigned Couple names and available photos without invitation fallback copy", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [card] }));
    expect(markup).toContain("John Smith &amp; Stacy Miller");
    expect(markup).toContain('src="https://example.test/john.jpg"');
    expect(markup).toContain('src="https://example.test/stacy.jpg"');
    expect(markup).toContain("SESSION 0");
    expect(markup).not.toContain("Pending Couple invitation");
    expect(markup).toContain('href="/workspace/cases/case-1"');
    expect(markup).toContain("relative flex h-full flex-row items-start gap-4");
    expect(markup).toContain("justify-start");
    expect(markup).toContain("flex min-w-0 flex-1 items-start gap-4");
    expect(markup.indexOf('aria-label="John Smith &amp; Stacy Miller partner photos"')).toBeLessThan(markup.indexOf("John Smith &amp; Stacy Miller</h2>"));
    expect(markup).toContain("Next Meeting");
    expect(markup).toContain("Progress");
    expect(markup).not.toContain("Schedule Initial Meeting");
    expect(markup).not.toContain("<button");
  });

  it("shows Not scheduled in the Session card when the retained current meeting was cancelled", () => {
    const cancelledMeeting = { id: "cancelled-initial", sessionId: null, caseSessionId: null, startsAt: "2027-01-02T18:00:00Z", endsAt: "2027-01-02T19:00:00Z", location: "Fremont", completedAt: null, cancelledAt: "2026-12-28T19:37:30Z", createdAt: "2026-12-28T19:37:30Z" };
    const cancelledCard = { ...card, state: sessionCardState("matched", [], [cancelledMeeting], []) };
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [cancelledCard] }));

    expect(markup).toContain("Not scheduled");
    expect(markup).not.toContain("Jan 2, 2027");
  });

  it("shows the saved team availability in the Workspace header only when authorized team data is available", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, {
      cards: [],
      availability: { teamId: "team-1", acceptingNewCouples: true },
    }));
    expect(markup).toContain("Accepting New Couples");
    expect(markup).toContain('data-state="checked"');
    expect(markup).toContain("flex-col gap-4 sm:flex-row sm:items-start sm:justify-between");
    expect(markup).toContain("sm:pt-2");
    expect(markup).not.toContain("accepting-new-couples-description");
  });

  it("reflects a saved OFF value on initial render", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, {
      cards: [],
      availability: { teamId: "team-1", acceptingNewCouples: false },
    }));
    expect(markup).toContain('data-state="unchecked"');
  });

  it("places the existing hierarchy dialog below availability in the right-aligned header actions", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, {
      cards: [],
      availability: { teamId: "team-1", acceptingNewCouples: true },
      hierarchy: { campuses: [] },
      currentTeamId: "team-1",
    }));
    expect(markup.indexOf("Accepting New Couples")).toBeLessThan(markup.indexOf("View Hierarchy"));
    expect(markup).toContain("items-end");
    expect(markup).toContain("data-state=\"checked\"");
  });

  it("does not render team availability when the user has no active authorized team", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [], availability: null }));
    expect(markup).not.toContain("Accepting New Couples");
  });

  it("keeps assigned cases visible but hides availability controls during impersonation", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, {
      cards: [card],
      availability: { teamId: "team-1", acceptingNewCouples: true },
      readOnly: true,
    }));
    expect(markup).toContain('href="/workspace/cases/case-1"');
    expect(markup).toContain("View assigned counseling cases, current Sessions, and progress.");
    expect(markup).not.toContain("Accepting New Couples");
    expect(markup).not.toContain("<button");
  });

  it("shows an accurate empty state for a Coach with no assigned cases", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [], isCoachWorkspace: true }));
    expect(markup).toContain("Your team is ready to serve");
    expect(markup).toContain("accepting new Couple assignments");
    expect(markup).toContain("No active counseling cases are available to display for your Coach Team");
    expect(markup).not.toContain("Schedule Initial Meeting");
    expect(markup).not.toContain("Progress");
    expect(markup).not.toContain("Pending Couple invitation");
    expect(markup).not.toContain('href="/workspace/cases/');
    expect(markup).not.toContain("<button");
    expect(markup).not.toContain("Initial Meeting");
  });

  it("keeps compact horizontal Session cards stacked beside the hierarchy rail", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [card], workspaceRail: createElement("aside", null, "Hierarchy") }));
    expect(markup).toContain("auto-rows-fr");
    expect(markup).toContain("items-stretch");
    expect(markup).toContain("relative flex h-full flex-row items-start gap-4");
    expect(markup).toContain("relative z-0 flex min-w-0 flex-1 items-start gap-4");
    expect(markup).toContain("mt-3 grid gap-x-5 gap-y-2 border-t");
    expect(markup).not.toContain("md:grid-cols-2");
    expect(markup).toContain("md:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]");
    expect(markup).toContain('aria-label="Counseling workspace"');
    expect(markup).toContain("Hierarchy");
    expect(markup).not.toContain("h-auto");
  });

  it("keeps the empty state in the card grid and hierarchy in its own column", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [], workspaceRail: createElement("aside", null, "Hierarchy"), isCoachWorkspace: true }));
    expect(markup).toContain("Your team is ready to serve");
    expect(markup).toContain("accepting new Couple assignments");
    expect(markup).toContain("auto-rows-fr");
    expect(markup).toContain("Hierarchy");
    expect(markup).toContain("md:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]");
  });

  it("keeps multiple Session cards in one column beside the hierarchy", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [card, { ...card, caseId: "case-2", coupleName: "Alex & Jordan" }], workspaceRail: createElement("aside", null, "Hierarchy") }));
    expect(markup).not.toContain("md:grid-cols-2");
    expect(markup).toContain("John Smith &amp; Stacy Miller");
    expect(markup).toContain("Alex &amp; Jordan");
    expect(markup).toContain("md:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]");
  });

  it("keeps three and additional Couple cards in equal-height rows without clipping long content", () => {
    const longCard = {
      ...card,
      caseId: "case-2",
      coupleName: "Alexandria and Jordan with a Longer Couple Display Name",
      state: sessionCardState("active", [{ id: "session-1", number: 1, title: "A Session Title That Wraps Without Being Truncated", isFinal: false }], [], [], [{ id: "case-session-1", sessionId: "session-1", actualSequence: 1, templateSequence: 1, title: "A Session Title That Wraps Without Being Truncated", status: "active", isFinal: false, homeworkAssignmentRevisionId: null, materialReleasedAt: "2026-11-01T00:00:00Z", homeworkReleasedAt: null }]),
    };
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [card, { ...card, caseId: "case-2" }, { ...card, caseId: "case-3" }], workspaceRail: createElement("aside", null, "Hierarchy") }));
    const variedMarkup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [card, longCard, { ...card, caseId: "case-3" }], workspaceRail: createElement("aside", null, "Hierarchy") }));
    expect(markup).not.toContain("md:grid-cols-2");
    expect((markup.match(/aria-label="Open counseling case for/g) ?? [])).toHaveLength(3);
    expect(variedMarkup).toContain("Alexandria and Jordan with a Longer Couple Display Name");
    expect(variedMarkup).toContain("A Session Title That Wraps Without Being Truncated");
    expect(variedMarkup).toContain("flex min-w-0 flex-1 items-start gap-4");
    expect(variedMarkup).toContain("mt-3 grid gap-x-5 gap-y-2 border-t");
    expect(variedMarkup).not.toContain("truncate");
    expect(variedMarkup).not.toContain("h-auto");
  });

  it("retains the existing non-Coach empty state", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [] }));
    expect(markup).toContain("Your case list is clear");
    expect(markup).toContain("No active counseling cases are available to display for your Counselor Team");
    expect(markup).not.toContain("Pending couple assignment");
  });

  it("keeps the Campus Lead empty state when its now-removed rail is absent", () => {
    const markup = renderToStaticMarkup(createElement(SessionsWorkspace, { cards: [], isCampusLeadWorkspace: true }));
    expect(markup).toContain("There are no active counseling cases across your assigned campuses right now.");
    expect(markup).not.toContain("No active counseling cases are available to display for your Counselor Team");
    expect(markup).not.toContain("Across Your Campuses");
  });
});
