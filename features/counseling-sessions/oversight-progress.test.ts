import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props); } }));
vi.mock("@/components/ui/tabs", async (importOriginal) => {
  const tabs = await importOriginal<typeof import("@/components/ui/tabs")>();
  return {
    ...tabs,
    // Static markup has no tab interactions. Mount each panel so its contents can be asserted.
    TabsContent: (props: Parameters<typeof tabs.TabsContent>[0]) => createElement(tabs.TabsContent, { ...props, forceMount: true }),
  };
});

import { TeamCounselingProgress } from "./oversight-progress";
import { sessionCardState, type CaseSession, type Meeting } from "./model";
import type { CounselingOversightProgress } from "./oversight-queries";
import type { OversightTeamNode } from "./oversight-rail-queries";

const progress: CounselingOversightProgress[] = [{
  teamId: "coach-team",
  teamName: "Coach Team",
  caseId: "case-1",
  coupleId: "couple-1",
  coupleName: "Alex & Blair",
  caseStatus: "Active",
  sessionProgress: "2 of 12 Sessions",
  nextMeetingAt: null,
  homeworkStatus: "Complete",
}];

const childTeam: OversightTeamNode = {
  id: "counselor-team",
  name: "Counselor Team Name",
  campus: "Fremont",
  href: "/people/counselor-team",
  role: "Counselor",
  cases: [],
  children: [],
};

describe("team counseling progress cards", () => {
  it("renders progress and supervised teams as independent sibling cards", () => {
    const markup = renderToStaticMarkup(createElement(TeamCounselingProgress, {
      teamId: "coach-team",
      progress,
      childTeams: [childTeam],
    }));

    expect((markup.match(/<section/g) ?? [])).toHaveLength(2);
    expect(markup.indexOf("Counseling Progress")).toBeLessThan(markup.indexOf("Supervised Counselor Teams"));
    expect(markup).toContain("Alex &amp; Blair");
    expect(markup).toContain("Counselor Team Name");
    expect(markup).toContain("Fremont");
  });

  it("keeps the team name above wrapping metadata and preserves row interactions", () => {
    const markup = renderToStaticMarkup(createElement(TeamCounselingProgress, {
      teamId: "coach-team",
      progress: [],
      childTeams: [childTeam],
    }));

    expect(markup).toContain("flex min-w-0 items-center gap-2 px-2 py-2 sm:px-3");
    expect(markup).toContain("Counselor · Fremont · 0 Couples");
    expect(markup).toContain("break-words text-xs text-text-muted");
    expect(markup).toContain('aria-label="Expand Counselor team Counselor Team Name"');
    expect(markup).toContain('href="/people/counselor-team"');
    expect(markup).not.toContain("Counselor Member");
    expect(markup).not.toContain("member@example.test");
    expect(markup).not.toContain("https://photos.example.test/member.avif");
    expect(markup).toContain('href="/people/counselor-team"');
    expect(markup).toContain("No active Couples assigned to this team.");
  });

  it("renders direct Coach cases inline with one expanded case and the four read-only summary tabs", () => {
    const markup = renderToStaticMarkup(createElement(TeamCounselingProgress, {
      teamId: "coach-team",
      progress: [progress[0], { ...progress[0], caseId: "case-2", coupleName: "Chris & Dana" }],
      inline: true,
      description: "Direct Coach cases only. Supervised Counselor cases remain in the Counselors card.",
      details: [
        { progress: progress[0], session: null, assessments: [], meetingNotifications: [] },
        { progress: { ...progress[0], caseId: "case-2", coupleName: "Chris & Dana" }, session: null, assessments: [], meetingNotifications: [] },
      ],
    }));

    expect(markup).toContain("Direct Coach cases only.");
    expect(markup).toContain("Supervised Counselor cases remain in the Counselors card.");
    expect(markup).toContain("Alex &amp; Blair");
    expect(markup).toContain("Chris &amp; Dana");
    expect(markup).toContain("aria-label=\"Toggle counseling progress for Alex &amp; Blair\"");
    expect(markup).toContain("aria-label=\"Toggle counseling progress for Chris &amp; Dana\"");
    expect(markup.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(1);
    expect(markup).toContain("Session progress: 2 of 12 Sessions");
    expect(markup).toContain("Session");
    expect(markup).toContain("Homework");
    expect(markup).toContain("Meetings &amp; Reminders");
    expect(markup).toContain("Assessments");
  });

  it("shows the direct-case empty state when only subordinate cases are supplied", () => {
    const markup = renderToStaticMarkup(createElement(TeamCounselingProgress, {
      teamId: "parent-team", progress, inline: true,
    }));
    expect(markup).toContain("No active Couples assigned to this team.");
    expect(markup).not.toContain("Alex &amp; Blair");
  });

  it("renders authorized content in the four tabs without adding management controls", () => {
    const session: CaseSession = {
      id: "case-session", sessionId: "session-2", title: "Communication", actualSequence: 2, templateSequence: 2,
      status: "active", isFinal: false, homeworkAssignmentRevisionId: "revision", materialReleasedAt: "", homeworkReleasedAt: null,
    };
    const meeting: Meeting = {
      id: "meeting", caseSessionId: session.id, sessionId: session.sessionId, startsAt: "2026-12-15T20:00:00Z",
      endsAt: "2026-12-15T21:00:00Z", completedAt: null, createdAt: "2026-12-10T10:00:00Z", location: "Fremont",
    };
    const item = progress[0];
    const markup = renderToStaticMarkup(createElement(TeamCounselingProgress, {
      teamId: item.teamId, progress, inline: true,
      details: [{
        progress: item,
        session: {
          caseId: item.caseId, coupleId: item.coupleId, coupleName: item.coupleName, status: "active",
          partners: [{ id: "alex", name: "Alex", photoUrl: null }, { id: "blair", name: "Blair", photoUrl: null }],
          state: sessionCardState("active", [{ id: session.sessionId, title: session.title, number: 2, isFinal: false }], [meeting], [], [session]),
          team: { counselor: { id: item.teamId, name: item.teamName }, coach: null, campusLead: null },
          publishedSessions: [], homework: null, materialSessions: [session],
          homeworkSessions: [{
            caseSessionId: session.id, sessionId: session.sessionId, title: session.title, actualSequence: 2, templateSequence: 2,
            status: "active", revisionAssigned: true,
            partners: [{ profileId: "alex", progressId: "progress", name: "Alex", status: "submitted" }],
          }],
        },
        assessments: [{
          id: "assessment", title: "Communication Styles", description: null, publishedVersionId: null,
          publishedVersionNumber: null, systemDefaultSessionId: null,
          schedule: { id: "schedule", sessionId: session.sessionId, caseSessionId: session.id, progressionCaseSessionId: session.id, requiredForProgression: true, source: "system_default" },
          partners: [{ profileId: "alex", name: "Alex", status: "completed", latestScores: [], history: [] }, { profileId: "blair", name: "Blair", status: "in_progress", latestScores: [], history: [] }],
        }],
        meetingNotifications: [],
      }],
    }));
    expect(markup).toContain("SESSION 2: Communication");
    expect(markup).toContain(">submitted<");
    expect(markup).toContain("Upcoming Meeting");
    expect(markup).toContain(" · Fremont");
    expect(markup).toContain("Communication Styles");
    expect(markup).toContain("1 of 2 submitted");
    expect(markup).not.toMatch(/View Answers|Reschedule|Resend|Schedule Assessment/);
  });
});
