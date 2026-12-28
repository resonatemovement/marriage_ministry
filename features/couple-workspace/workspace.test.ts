import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props); } }));
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => createElement("img", props) }));
vi.mock("@/features/counseling-sessions/meeting-realtime", () => ({ MeetingRealtime: ({ caseId }: { caseId: string }) => createElement("i", { "data-meeting-case": caseId }) }));
vi.mock("@/features/counseling-sessions/case-lifecycle-realtime", () => ({ CaseLifecycleRealtime: ({ caseId }: { caseId: string }) => createElement("i", { "data-lifecycle-case": caseId }) }));
vi.mock("@/features/counseling-sessions/homework-progress-realtime", () => ({ HomeworkProgressRealtime: ({ assignmentRevisionId }: { assignmentRevisionId: string }) => createElement("i", { "data-homework-revision": assignmentRevisionId }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/in-app-actions", () => ({ markInAppNotificationRead: vi.fn() }));

import { CoupleWorkspace } from "./workspace";
import { homeworkProgressBadgeClass } from "@/features/homework/presentation";
import type { CoupleWorkspaceData } from "./queries";

const data = {
  caseId: "case-1",
  coupleName: "Alex & Jordan",
  partners: [{ id: "partner-1", name: "Alex", photoUrl: null }, { id: "partner-2", name: "Jordan", photoUrl: null }],
  status: "active", completed: false, totalSessions: 3,
  team: { counselor: { caseId: "case-1", id: "counselor-team", name: "Counselor Team" } },
  currentSession: { id: "session-1", caseSessionId: "case-session-1", number: 2, actualSequence: 1, title: "Connection" },
  homeworkRequired: true,
  homeworkRevisionId: "homework-revision",
  initialMeeting: null, nextMeeting: { startsAt: "2026-10-10T18:00:00.000Z", location: "Fremont" },
  homework: { title: "Listening practice", status: "not_started" as const },
  assessments: [],
};
const formattedMeeting = (startsAt: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(startsAt));

describe("CoupleWorkspace", () => {
  it("shows the compact readiness banner directly below the workspace header when this partner is ready", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: {
        ...data,
        homework: { status: "reviewed" },
        assessments: [{ assignmentId: "required-assessment", title: "Assessment", description: null, sessionTitle: "Session 2", status: "completed", requiredForProgression: true, participantName: "Alex", primaryResults: [] }],
      },
      prepareEnrich: null,
    }));
    const header = html.indexOf("Follow your counseling journey");
    const banner = html.indexOf("You&#x27;re ready for your next Session!");
    const nextContent = html.indexOf(">Current Session</p>", banner);
    expect(banner).toBeGreaterThan(header);
    expect(banner).toBeLessThan(nextContent);
    const statusStart = html.lastIndexOf('<div role="status"', banner);
    const statusEnd = html.indexOf("</div>", banner) + "</div>".length;
    const status = html.slice(statusStart, statusEnd);
    expect(status).toContain("flex items-center gap-2");
    expect(status).toContain("bg-success-soft");
    expect(status).toContain("text-success-strong");
    expect(status).not.toContain("href=");
    expect(status).not.toContain("button");
  });

  it("does not show readiness for incomplete requirements, an established Session missing, completed counseling, or View As", () => {
    const readyData: CoupleWorkspaceData = {
      ...data,
      homework: { status: "submitted" as const },
      assessments: [{ assignmentId: "required-assessment", title: "Assessment", description: null, sessionTitle: "Session 2", status: "completed" as const, requiredForProgression: true, participantName: "Alex", primaryResults: [] }],
    };
    const rendersBanner = (workspaceData: CoupleWorkspaceData, readOnly = false) => renderToStaticMarkup(createElement(CoupleWorkspace, { data: workspaceData, prepareEnrich: null, readOnly })).includes("You&#x27;re ready for your next Session!");

    expect(rendersBanner({ ...readyData, homework: { status: "in_progress" } })).toBe(false);
    expect(rendersBanner({ ...readyData, assessments: [{ ...readyData.assessments[0]!, status: "not_started" }] })).toBe(false);
    expect(rendersBanner({ ...readyData, currentSession: null })).toBe(false);
    expect(rendersBanner({ ...readyData, completed: true })).toBe(false);
    expect(rendersBanner(readyData, true)).toBe(false);
  });

  it("does not block readiness on optional assignments", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, homeworkRequired: false, homework: null, assessments: [{ assignmentId: "optional-assessment", title: "Assessment", description: null, sessionTitle: "Session 2", status: "not_started", requiredForProgression: false, participantName: "Alex", primaryResults: [] }] },
      prepareEnrich: null,
    }));
    expect(html).toContain("You&#x27;re ready for your next Session!");
  });

  it("keeps the assigned team compact and links to the authorized case contact detail", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data,
      prepareEnrich: null,
    }));
    expect(html).toContain("Counselor Team");
    expect(html).toContain('href="/workspace/contacts/case-1/counselor-team"');
    expect(html).not.toContain("adam@example.test");
    expect(html).not.toContain("Lynda Carter");
    expect(html).toContain('href="/workspace/contacts/case-1/counselor-team"');
    expect(html).not.toContain(">Counselor</p>");
    expect(html).toContain('focus-visible:bg-sidebar-accent');
  });

  it("shows a single resolved Counselor name as the unified linked team entry", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, team: { counselor: { caseId: "case-1", id: "counselor-team", name: "John Smith" } } },
      prepareEnrich: null,
    }));
    expect(html).toContain(">John Smith</a>");
    expect(html).not.toContain("Counseling Team</p><div class=\"mt-3\"><p");
  });

  it("replaces the four overview cards with one completed-program review card", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, status: "finished", completed: true, currentSession: null, homework: null, nextMeeting: null },
      prepareEnrich: null,
    }));
    expect(html).toContain("Congratulations! You&#x27;ve Completed the Program!");
    expect(html).toContain("You&#x27;ve completed your counseling journey with Resonate.");
    expect(html).toContain("Your Session Material and completed Homework will remain available whenever you&#x27;d like to revisit them.");
    expect(html).toContain('href="/workspace/sessions"');
    expect(html).toContain("Review Session Material");
    expect(html).toContain(">Current Session</p>");
    expect(html).toContain("Counseling Team");
    expect(html).toContain('href="/workspace/contacts/case-1/counselor-team"');
    expect(html).not.toContain(">Homework</p>");
    expect(html).not.toContain(">Next Meeting</p>");
    expect(html).not.toContain(">Counseling Progress</p>");
    const rail = html.slice(html.indexOf("<aside"), html.indexOf("</aside>"));
    expect(rail).not.toContain("Counseling Status");
    expect(html).toContain("Completed");
    expect(rail).toContain("Counseling Team");
    expect(rail).toContain("Prepare &amp; Enrich");
  });

  it("shows the Current Session action card without a Homework status before a Session is scheduled", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, status: "inactive", completed: false, currentSession: null, homework: null, nextMeeting: null },
      prepareEnrich: null,
    }));
    expect(html).not.toContain("Congratulations!");
    expect(html).toContain(">Current Session</p>");
    expect(html).toContain("Your counseling team will add Session access when your first Session is scheduled.");
    expect(html).not.toContain("Homework status unavailable");
    expect(html).not.toContain(">Open Session</a>");
    expect(html).toContain(">Upcoming Meeting</p>");
    expect(html).toContain(">Counseling Progress</p>");
  });

  it("shows a Current Session action card and preserves both Session and Homework navigation", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data, prepareEnrich: null }));
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('href="/workspace"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]"');
    expect(html).toContain("Assessments");
    expect(html).toContain("No Assessments assigned");
    expect(html).toContain('class="min-w-0 space-y-4"');
    expect(html).toContain('rounded-lg border border-black/[0.04] bg-surface');
    expect(html.indexOf("Couple Workspace")).toBeLessThan(html.indexOf("Alex &amp; Jordan"));
    expect(html.indexOf("Alex &amp; Jordan")).toBeLessThan(html.indexOf("Counseling Status"));
    expect(html).toContain("Session 2: Connection");
    expect(html).toContain("Session 1 of 3");
    expect(html).toContain("Open Session");
    expect(html).toContain('href="/workspace/sessions/case-session-1"');
    expect(html).toContain(">Current Session</p>");
    expect(html).toContain(`${homeworkProgressBadgeClass("not_started")}">Homework: Not Started</span>`);
    expect(html).not.toContain('href="/workspace/sessions/case-session-1?tab=homework"');
    expect(html).not.toContain('aria-label="Open Session Homework"');
    expect(html).toContain("Upcoming Meeting");
    expect(html).toContain('data-meeting-case="case-1"');
    expect(html).toContain('data-lifecycle-case="case-1"');
    expect(html).toContain(formattedMeeting(data.nextMeeting.startsAt));
    expect(html).toContain("Counseling Progress");
    expect(html).toContain('class="grid items-stretch gap-4 sm:grid-cols-2"');
    expect(html.match(/h-full p-5/g)).toHaveLength(2);
    expect(html).toContain("-space-x-3");
    expect(html.match(/border-2 border-white/g)).toHaveLength(2);
    expect(html).toContain("Not Started");
    expect(html).not.toContain("Private to you");
    expect(html).not.toContain("Continue Homework");
    expect(html).not.toContain("Session Material Page");
    expect(html).not.toContain("Your response");
    expect(html.indexOf("Current Session")).toBeLessThan(html.indexOf("Not Started"));
    expect(html.indexOf("Upcoming Meeting")).toBeLessThan(html.indexOf("Not Started"));
    expect(html.indexOf("Homework")).toBeLessThan(html.indexOf("Counseling Progress"));
    const rail = html.slice(html.indexOf("<aside"), html.indexOf("</aside>"));
    expect(rail.indexOf("Counseling Team")).toBeLessThan(rail.indexOf("Prepare &amp; Enrich"));
    expect(rail).not.toContain("Counseling Status");
    expect((html.match(/>Counseling Status<\/p>/g) ?? [])).toHaveLength(1);
    expect(rail).not.toContain("Next Step");
    expect(html).not.toContain("Schedule");
    expect(html).not.toContain("Close Case");
    expect(html).toContain('href="/workspace/contacts/case-1/counselor-team"');
    expect(html).toContain(">Counselor Team</a>");
    expect(html).not.toContain("Campus Lead Team");
    expect(html).not.toContain("Coach Team");
  });

  it("reports unavailable impersonated assessment reads without claiming that none are assigned", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data: { ...data, assessmentsUnavailable: true }, prepareEnrich: null, readOnly: true }));
    expect(html).toContain("Assessments temporarily unavailable");
    expect(html).toContain("Assessment details could not be loaded for this read-only view.");
    expect(html).not.toContain("No Assessments assigned");
  });

  it("keeps Couple Version as the final right-rail card", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data, prepareEnrich: { id: "document", slot: "couple", fileName: "couple.pdf", contentType: "application/pdf", sizeBytes: 100 } }));
    expect(html).toContain("Couple Version");
    expect(html).not.toContain("Counselor Copy");
    expect(html).toContain('href="/workspace/prepare-enrich"');
    expect(html.indexOf("Counseling Status")).toBeLessThan(html.indexOf("Counseling Team"));
    expect(html.lastIndexOf("Prepare &amp; Enrich")).toBeGreaterThan(html.lastIndexOf("Counseling Team"));
    expect(html.lastIndexOf("Prepare &amp; Enrich")).toBe(html.indexOf("Prepare &amp; Enrich"));
  });

  it("places partner identity in the main-column header card and keeps right rail beside it", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data, prepareEnrich: null }));
    const shellStart = html.indexOf('class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]"');
    const mainColumn = html.slice(shellStart, html.indexOf("<aside", shellStart));
    expect(mainColumn).toContain('class="min-w-0 space-y-4"');
    expect(mainColumn).toContain("p-5");
    expect(mainColumn).toContain('aria-label="Alex &amp; Jordan partner photos"');
    expect(mainColumn).toContain("Follow your counseling journey, current Session, and next meeting.");
    expect(mainColumn.indexOf("Couple Workspace")).toBeLessThan(mainColumn.indexOf("Current Session"));
  });

  it("uses the Initial Meeting state before a Session is scheduled", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data: { ...data, currentSession: null, homework: null, nextMeeting: { startsAt: "2026-10-10T18:00:00.000Z", location: "Fremont" } }, prepareEnrich: null }));
    expect(html).toContain("Initial Meeting");
    expect(html).toContain("In Progress");
    expect(html).toContain(formattedMeeting(data.nextMeeting.startsAt));
    expect(html).toContain("Your counseling team will add Session access when your first Session is scheduled.");
    expect(html).not.toContain("Homework will appear when your first Session begins.");
    expect(html).not.toContain("Homework status unavailable");
    expect(html).not.toContain("Your response");
    expect(html).not.toContain("Status:");
  });

  it("shows no assigned Homework without inventing a status and preserves Homework navigation", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, homeworkRequired: false, homework: null },
      prepareEnrich: null,
    }));
    expect(html).toContain("No Homework assigned for this Session");
    expect(html).not.toContain(`${homeworkProgressBadgeClass("not_started")}">Not Started</span>`);
    expect(html).not.toContain(`${homeworkProgressBadgeClass("submitted")}">Submitted</span>`);
    expect(html).not.toContain('href="/workspace/sessions/case-session-1?tab=homework"');
    expect(html).not.toContain("Your response");
  });

  it.each([
    ["not_started", "Not Started", "bg-surface-muted text-text-muted"],
    ["in_progress", "In Progress", "bg-info-soft text-info-strong"],
    ["submitted", "Submitted", "bg-success-soft text-success-strong"],
    ["reviewed", "Reviewed", "bg-success-soft text-success-strong"],
  ] as const)("shows %s as the partner-specific Homework status in the action card", (status, label, badgeClass) => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, homework: { status } },
      prepareEnrich: null,
    }));
    expect(html).toContain(`<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${badgeClass}">Homework: ${label}</span>`);
    expect(html).not.toContain('href="/workspace/sessions/case-session-1?tab=homework"');
  });

  it("places the labeled Homework status at top right and Open Session at the lower left", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data, prepareEnrich: null }));
    const headingIndex = html.indexOf(">Current Session</p>");
    const badgeIndex = html.indexOf(">Homework: Not Started</span>");
    const openSessionIndex = html.indexOf(">Open Session<");

    expect(html).toContain("flex flex-wrap items-center justify-between gap-2");
    expect(html).toContain("mt-3 flex flex-wrap items-center justify-start gap-3");
    expect(headingIndex).toBeLessThan(badgeIndex);
    expect(badgeIndex).toBeLessThan(openSessionIndex);
    expect(html).not.toContain(">Homework</a>");
  });

  it("shows unavailable when required Homework has no partner status", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data: { ...data, homework: null }, prepareEnrich: null }));
    expect(html).toContain("Homework status unavailable");
    expect(html).not.toContain(">Not Started</span>");
    expect(html).toContain('href="/workspace/sessions/case-session-1"');
  });

  it("keeps the action card and primary action responsive within the existing dashboard grid", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, { data, prepareEnrich: null }));
    expect(html).toContain('class="grid items-stretch gap-4 sm:grid-cols-2"');
    expect(html).toContain("h-full p-5");
    expect(html).toContain('class="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-primary px-4');
  });

  it("shows a rescheduled authored follow-up Meeting with its location only once", () => {
    const startsAt = "2026-10-15T18:30:00.000Z";
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, nextMeeting: { startsAt, location: "In person" } },
      prepareEnrich: null,
    }));
    expect(html).toContain(`${formattedMeeting(startsAt)} · In person`);
    expect(html.match(/In person/g)).toHaveLength(1);
    expect(html).not.toContain("Oct 10, 2026");
  });

  it("labels the Couple's current position as a Session count without implying completion", () => {
    const html = renderToStaticMarkup(createElement(CoupleWorkspace, {
      data: { ...data, totalSessions: 2, currentSession: { ...data.currentSession!, number: 2, actualSequence: 2 } },
      prepareEnrich: null,
    }));
    expect(html).toContain("Session 2 of 2");
    expect(html).not.toContain("2 of 2 Sessions");
    expect(html).toContain('style="width:100%"');
    expect(html).toContain("Current Session");
    expect(html).toContain("Session 2: Connection");
    expect(html).not.toContain("Counseling journey complete");
  });
});
