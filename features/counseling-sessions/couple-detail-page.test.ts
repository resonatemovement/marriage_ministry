import { createElement, type ImgHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props as ImgHTMLAttributes<HTMLImageElement>); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));
vi.mock("./actions", () => ({ scheduleInitialMeeting: vi.fn(), completeInitialMeeting: vi.fn(), completeSessionScheduleNext: vi.fn(), completeCounselingProgram: vi.fn(), closeCounselingCaseIncomplete: vi.fn(), scheduleFollowupMeeting: vi.fn(), rescheduleSessionMeeting: vi.fn(), resetCounselingJourney: vi.fn() }));
vi.mock("./homework-progress-realtime", () => ({ HomeworkProgressRealtime: ({ assignmentRevisionId }: { assignmentRevisionId: string }) => createElement("i", { "data-homework-revision": assignmentRevisionId }) }));
vi.mock("./meeting-realtime", () => ({ MeetingRealtime: ({ caseId }: { caseId: string }) => createElement("i", { "data-meeting-case": caseId }) }));
vi.mock("./case-lifecycle-realtime", () => ({ CaseLifecycleRealtime: ({ caseId }: { caseId: string }) => createElement("i", { "data-lifecycle-case": caseId }) }));
vi.mock("./meeting-notification-realtime", () => ({ MeetingNotificationRealtime: ({ meetingId }: { meetingId: string }) => createElement("i", { "data-notification-meeting": meetingId }) }));
vi.mock("@/features/session-materials-export/export-session-materials-button", () => ({ ExportSessionMaterialsButton: ({ caseSessionId, sessionLabel }: { caseSessionId: string; sessionLabel?: string }) => createElement("div", { "data-export-session": caseSessionId }, createElement("button", { "aria-label": sessionLabel ? `Preview PDF for ${sessionLabel}` : undefined }, "Preview PDF"), createElement("button", { "aria-label": sessionLabel ? `Download PDF for ${sessionLabel}` : undefined }, "Download PDF")) }));

import { CounselorMaterialTabContent, CounselingCoupleDetailPage } from "./couple-detail-page";
import type { CounselorAssessment } from "@/features/assessments/counselor-management-model";

vi.mock("./homework-reopen-actions", () => ({ reopenParticipantHomework: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./homework-reopen-button", () => ({ ReopenHomeworkButton: ({ partnerName, viewAnswersHref, canReopen }: { partnerName: string; viewAnswersHref?: string; canReopen: boolean }) => createElement("div", null, viewAnswersHref ? createElement("a", { href: viewAnswersHref }, "View Answers") : null, canReopen ? `Reopen Homework for ${partnerName}` : null) }));
vi.mock("@/features/assessments/counselor-assessment-management", () => ({
  CounselorAssessmentSchedulingSettings: () => createElement("section", { "aria-label": "Scheduling Settings" }, "Scheduling settings"),
  CounselorAssessmentCards: ({ compactSummary }: { compactSummary?: boolean }) => createElement("section", { "aria-label": "Assessments", "data-compact-summary": compactSummary }, "Assessment management"),
}));
import type { CounselingSessionCard } from "./queries";

const card: CounselingSessionCard = {
  caseId: "case-1", coupleId: "couple-1", coupleName: "Anthony Jones & Amy Lee", status: "active",
  partners: [{ id: "anthony", firstName: "Anthony", name: "Anthony Jones", photoUrl: "https://example.test/anthony.avif" }, { id: "amy", firstName: "Amy", name: "Amy Lee", photoUrl: null }],
  state: { kind: "session", label: "SESSION 2", detail: "Communication", action: "complete-session", canReschedule: true, session: { id: "session-2", number: 2, title: "Communication", isFinal: false }, caseSession: { id: "case-session", sessionId: "session-2", actualSequence: 2, templateSequence: 2, title: "Communication", status: "active", isFinal: false, homeworkAssignmentRevisionId: "homework-revision", materialReleasedAt: "2026-10-10T00:00:00Z", homeworkReleasedAt: "2026-10-10T00:00:00Z" }, nextSession: { id: "session-3", number: 3, title: "Trust", isFinal: false }, meeting: { id: "meeting", sessionId: "session-2", caseSessionId: "case-session", startsAt: "2026-10-12T19:00:00Z", endsAt: "2026-10-12T20:00:00Z", location: "Church", completedAt: null, createdAt: "2026-10-11T10:00:00Z" }, nextMeeting: { id: "meeting", sessionId: "session-2", caseSessionId: "case-session", startsAt: "2026-10-12T19:00:00Z", endsAt: "2026-10-12T20:00:00Z", location: "Church", completedAt: null, createdAt: "2026-10-11T10:00:00Z" }, pastMeetings: [{ id: "meeting-one", sessionId: "session-2", caseSessionId: "case-session", startsAt: "2026-10-05T19:00:00Z", endsAt: "2026-10-05T20:00:00Z", location: "Church", completedAt: "2026-10-05T20:00:00Z", createdAt: "2026-10-04T10:00:00Z" }], previousMeeting: null, progress: "Session 2 of 6" },
  publishedSessions: [{ id: "session-1", number: 1, title: "Foundations", isFinal: false }, { id: "session-2", number: 2, title: "Communication", isFinal: false }],
  team: { campusLead: { id: "lead-team", name: "Davis & Morgan" }, coach: { id: "coach-team", name: "James & Gina Jacobs" }, counselor: { id: "counselor-team", name: "Taylor & Jordan Reed" } },
  homework: { title: "Session 2 Homework", complete: false, partners: [{ progressId: "progress-anthony", profileId: "anthony", name: "Anthony Jones", status: "submitted" }, { progressId: "progress-amy", profileId: "amy", name: "Amy Lee", status: "in_progress" }] },
  materialSessions: [{ id: "case-session", sessionId: "session-2", title: "Communication", actualSequence: 2, templateSequence: 2, status: "active" }, { id: "case-session-completed", sessionId: "session-3", title: "Trust", actualSequence: 3, templateSequence: 3, status: "completed" }],
  homeworkSessions: [
    { caseSessionId: "case-session", sessionId: "session-2", title: "Communication", actualSequence: 2, templateSequence: 2, status: "active", revisionAssigned: true, partners: [{ progressId: "progress-anthony", profileId: "anthony", name: "Anthony Jones", status: "submitted" }, { progressId: "progress-amy", profileId: "amy", name: "Amy Lee", status: "in_progress" }] },
    { caseSessionId: "case-session-completed", sessionId: "session-3", title: "Trust", actualSequence: 3, templateSequence: 3, status: "completed", revisionAssigned: true, partners: [{ progressId: "historical-anthony", profileId: "anthony", name: "Anthony Jones", status: "submitted" }, { progressId: "historical-amy", profileId: "amy", name: "Amy Lee", status: "not_started" }] },
  ],
};

describe("Counseling couple detail foundation", () => {
  it("keeps a cancelled meeting visible in the current Session while the overview header says Not scheduled", () => {
    const cancelledCard: CounselingSessionCard = {
      ...card,
      state: {
        ...card.state,
        meeting: { ...card.state.meeting!, cancelledAt: "2026-12-28T19:37:30Z" },
        nextMeeting: null,
      },
    };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: cancelledCard }));

    expect(markup).toContain("Not scheduled");
    expect(markup.match(/Cancelled Meeting/g)?.length).toBeGreaterThan(0);
  });

  it("keeps assigned Coach case identity visible but omits an inaccessible Couple contact link", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card, showCoupleContactLink: false }));
    expect(markup).toContain("Anthony Jones &amp; Amy Lee");
    expect(markup).not.toContain(`href="/workspace/contacts/${card.caseId}/${card.coupleId}"`);
  });

  it("shows the couple, partner photo fallback, current Session, status, and meeting", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(markup).toContain("Anthony Jones &amp; Amy Lee");
    expect(markup).toContain("Anthony Jones profile");
    expect(markup).toContain("Amy Lee profile placeholder");
    expect(markup).toContain("-space-x-3");
    expect(markup.match(/border-2 border-white/g)).toHaveLength(2);
    expect(markup).toContain("Communication");
    expect(markup).toContain("In Progress");
    expect(markup).toContain("Oct 12, 2026");
    expect(markup).toContain("Schedule Next Session");
    expect(markup).toContain("Current Session");
    expect(markup).toContain("Session 2");
    expect(markup).toContain("Upcoming Meeting");
    expect(markup).toContain(">Current</span>");
    expect(markup).not.toContain("Upcoming</span>");
    expect(markup).toContain("Church");
    expect(markup).toContain("Session 2 of 6");
    expect(markup).toMatch(/role="tablist"[^>]*aria-label="Counseling case sections"/);
    expect(markup).toContain(">Meetings &amp; Reminders</button>");
    expect(markup).toContain('data-meeting-case="case-1"');
    expect(markup).toContain('data-lifecycle-case="case-1"');
    expect(markup).toContain("Preview PDF");
    expect(markup).toContain("Download PDF");
  });

  it("uses the shared responsive overview in the role-aware case detail and preserves its identity link", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(markup).toContain('href="/workspace/contacts/case-1/couple-1"');
    expect(markup).toContain("grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3");
    expect(markup).toContain("Counseling Sessions and care details for this couple.");
    expect(markup.match(/>Counseling Status<\/p>/g) ?? []).toHaveLength(1);
    expect(markup).toContain("Session 2: Communication");
    expect(markup).toContain("Oct 12, 2026");
  });

  it("shows one Session Materials heading and keeps completed Session exports separate and accessible", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    const section = markup.slice(markup.indexOf('aria-label="Session Materials"'), markup.indexOf("aria-label=\"Current Session Homework summary\""));
    expect(section.match(/>Session Materials</g)).toHaveLength(1);
    expect(section.indexOf(">Session Materials")).toBeLessThan(section.indexOf('data-export-session='));
    expect(section).toContain('data-export-session="case-session"');
    expect(section).toContain('data-export-session="case-session-completed"');
    expect(section).toContain('aria-label="Preview PDF for Session 2: Communication"');
    expect(section).toContain('aria-label="Download PDF for Session 3: Trust"');
    expect(section).toContain("Session 2: Communication");
    expect(section).toContain("Session 3: Trust");
  });

  it("places Scheduling Settings and Assessments after Meeting Invites, separate from Homework and Session Materials", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card, assessmentManagement: { assessments: [], sessions: [], preferences: {} } }));
    expect(markup).toContain('role="tab"');
    expect(markup).toContain(">Homework</button>");
    expect(markup).toContain(">Settings</button>");
    expect(markup).toContain('aria-label="Assessments"');
    expect(markup).toContain("Assessment management");
  });

  it("shows required Assessment prerequisites in male-first order without exposing results", () => {
    const partners = [
      { id: "amy", firstName: "Amy", name: "Amy Lee", gender: "female" as const, photoUrl: null },
      { id: "anthony", firstName: "Anthony", name: "Anthony Jones", gender: "male" as const, photoUrl: null },
    ];
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card: { ...card, partners },
      assessmentManagement: {
        assessments: [{
          id: "assessment-1", title: "Initial Assessment", description: null,
          publishedVersionId: "version-1", publishedVersionNumber: 1, systemDefaultSessionId: "session-1",
          schedule: { id: "schedule-1", sessionId: "session-1", caseSessionId: "case-session", progressionCaseSessionId: "case-session", requiredForProgression: true, source: "system_default" },
          partners: [
            { profileId: "amy", name: "Amy Lee", status: "in_progress", latestScores: [{ label: "Private", score: 10, rank: 1, isPrimary: true }], history: [] },
            { profileId: "anthony", name: "Anthony Jones", status: "completed", latestScores: [], history: [] },
          ],
        }], sessions: [], preferences: {},
      },
    }));
    const caseActionsStart = markup.indexOf('aria-label="Case Actions"');
    const caseActions = markup.slice(caseActionsStart);
    expect(caseActions).not.toContain("Both partners must submit their required initial Assessments");
    expect(markup).not.toContain("Admin Homework override cannot bypass this requirement.");
    expect(markup).not.toContain("Private");
    expect(markup).not.toContain(">10</span>");
    expect(markup).not.toContain(">Admin override</span>");
    expect(caseActions).toContain(">Schedule Next Session</button>");
  });

  it("uses the Schedule Next Session label for Session 0 while retaining its existing completion flow", () => {
    const session0: CounselingSessionCard = {
      ...card,
      state: {
        ...card.state,
        kind: "initial",
        label: "SESSION 0",
        detail: "Initial Meeting",
        action: "complete-initial",
        session: null,
        caseSession: null,
        nextSession: card.publishedSessions[0],
        meeting: { ...card.state.meeting!, sessionId: null, caseSessionId: null },
        pastMeetings: [],
      },
    };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: session0 }));
    expect(markup).toContain("Schedule Next Session");
    expect(markup).toContain("Complete the initial meeting and schedule the couple’s first counseling session.");
    expect(markup).toContain("In Progress");
  });

  it("keeps a normal Session schedulable when it has no eligible published next Session", () => {
    const finalSequenceNormal = { ...card, state: { ...card.state, nextSession: null }, publishedSessions: [] };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: finalSequenceNormal }));
    expect(markup).toContain("Schedule Next Session");
    expect(markup).not.toContain("Complete Program");
    expect(markup).not.toContain("No eligible published next Session");
  });

  it("shows Complete Program only for an explicitly final authored Session", () => {
    const finalSession = { ...card, state: { ...card.state, caseSession: { ...card.state.caseSession!, isFinal: true }, nextSession: null }, publishedSessions: [] };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: finalSession }));
    expect(markup).toContain("Complete Program");
    expect(markup).not.toContain("Schedule Next Session");
  });

  it("keeps DEV Testing hidden unless the server grants the Super Admin DEV capability", () => {
    const ordinary = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    const devSuperAdmin = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card, canResetCounselingJourney: true }));
    expect(ordinary).not.toContain("DEV Testing");
    expect(devSuperAdmin).toContain("DEV Testing");
    expect(devSuperAdmin).toContain("Reset Counseling Journey");
    expect(devSuperAdmin.indexOf("DEV Testing")).toBeGreaterThan(devSuperAdmin.indexOf("</aside></section>"));
  });

  it("shows current Session Homework statuses in its compact summary", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(markup).toContain(">Homework Status</h2>");
    expect(markup).toContain("Session 2 Homework");
    expect(markup).toContain(">Anthony Jones</span>");
    expect(markup).toContain("Submitted");
    expect(markup).toContain(">Amy Lee</span>");
    expect(markup).toContain("In Progress");
    expect(markup).not.toContain("homework response");
    expect(markup).not.toContain("Current Homework");
    expect(markup).toContain('data-homework-revision="homework-revision"');
  });

  it("offers Reopen only for eligible submitted Homework on the active Session", () => {
    const unauthorized = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(unauthorized).not.toContain("Reopen Homework");

    const completed = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card: { ...card, state: { ...card.state, caseSession: { ...card.state.caseSession!, status: "completed" } } },
      canReopenHomework: true,
    }));
    expect(completed).not.toContain("Reopen Homework");
  });

  it("shows both Not Started statuses from the active pinned revision and keeps partner rows scoped", () => {
    const notStarted = {
      ...card,
      homework: {
        title: "Session 2 Homework",
        complete: false,
        partners: [
          { progressId: "progress-anthony", profileId: "anthony", name: "Anthony Jones", status: "not_started" as const },
          { progressId: "progress-amy", profileId: "amy", name: "Amy Lee", status: "not_started" as const },
        ],
      },
    };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: notStarted }));

    expect(markup).toContain('data-homework-revision="homework-revision"');
    expect(markup.match(/>Not Started<\/span>/g)).toHaveLength(2);
    expect(markup).toContain(">Anthony Jones</span>");
    expect(markup).toContain(">Amy Lee</span>");
    expect(markup).not.toContain("Homework status unavailable.");
  });

  it.each([
    ["not_started", "Not Started", "bg-surface-muted text-text-muted"],
    ["in_progress", "In Progress", "bg-info-soft text-info-strong"],
    ["submitted", "Submitted", "bg-success-soft text-success-strong"],
    ["reviewed", "Reviewed", "bg-success-soft text-success-strong"],
  ] as const)("renders counselor Homework status %s with the shared badge treatment", (status, label, badgeClasses) => {
    const homeworkCard = { ...card, homework: { ...card.homework!, partners: card.homework!.partners.map((partner, index) => index === 0 ? { ...partner, status } : partner) } };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: homeworkCard }));
    expect(markup).toContain(`${badgeClasses}">${label}</span>`);
  });

  it("uses definitive no-Homework wording for an assigned Session snapshot with no Homework", () => {
    const noHomework = { ...card, state: { ...card.state, caseSession: { ...card.state.caseSession!, homeworkAssignmentRevisionId: null, homeworkReleasedAt: null } }, homework: null };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: noHomework }));
    expect(markup).toContain("No Homework for this Session.");
    expect(markup).not.toContain("Not Started");
    expect(markup).not.toContain("data-homework-revision");
  });

  it("does not call missing assigned Homework a definitive no-Homework state", () => {
    const unavailable = { ...card, homework: null };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: unavailable }));
    expect(markup).toContain("Homework status unavailable.");
    expect(markup).not.toContain("No Homework for this Session");
  });

  it("does not mount live Homework invalidation for a completed Session", () => {
    const completed = { ...card, state: { ...card.state, caseSession: { ...card.state.caseSession!, status: "completed" as const } } };
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card: completed }));
    expect(markup).not.toContain("data-homework-revision");
  });

  it("uses the shared breadcrumb components for Workspace, Sessions, and the current couple", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(markup).toContain('aria-label="Breadcrumb"');
    expect((markup.match(/href="\/workspace"/g) ?? [])).toHaveLength(2);
    expect(markup).toContain('aria-current="page"');
    expect(markup).not.toContain(`href="/workspace/cases/${card.caseId}"`);
    expect(markup).not.toContain('role="link"');
    expect(markup).not.toContain('aria-disabled="true"');
  });

  it("shows only the shared Counselor Copy when a Prepare & Enrich document is available", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card,
      prepareEnrich: { id: "document-1", slot: "counselor", fileName: "counselor-report.pdf", contentType: "application/pdf", sizeBytes: 12 },
      assessmentManagement: { assessments: [{} as CounselorAssessment], sessions: [], preferences: {} },
    }));
    expect(markup).toContain("Prepare &amp; Enrich");
    expect(markup).toContain("Counselor Copy");
    expect(markup).toContain("counselor-report.pdf");
    expect(markup).toContain(`/workspace/cases/${card.caseId}/prepare-enrich`);
    expect(markup).not.toContain("Couple Version");
    expect(markup).not.toContain("Upload");
    expect(markup).not.toContain("Replace");
  });

  it("keeps the four right-rail cards in order and consolidates Session work in the main card", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card,
      prepareEnrich: { id: "document-1", slot: "counselor", fileName: "counselor-report.pdf", contentType: "application/pdf", sizeBytes: 12 },
      assessmentManagement: { assessments: [{} as CounselorAssessment], sessions: [], preferences: {} },
    }));
    expect(markup.indexOf("Counseling Progress")).toBeLessThan(markup.indexOf('aria-label="Assessments"'));
    expect(markup.indexOf('aria-label="Assessments"')).toBeLessThan(markup.indexOf("Prepare &amp; Enrich"));
    expect(markup).toContain('aria-label="Assessments" data-compact-summary="true"');
    expect(markup.indexOf("Prepare &amp; Enrich")).toBeLessThan(markup.indexOf("Case Actions"));
    expect(markup).toContain('aria-label="Case Actions"');
    expect(markup).not.toContain("Complete Session &amp; Schedule Next");
    expect(markup).not.toContain("Counseling Team");
    expect(markup).not.toContain(`href="/workspace/contacts/${card.caseId}/lead-team"`);
    expect(markup).not.toContain(`href="/workspace/contacts/${card.caseId}/coach-team"`);
    expect(markup).not.toContain(`href="/workspace/contacts/${card.caseId}/counselor-team"`);
    expect(markup).toContain("Current Session");
    expect(markup).toContain("Upcoming Meeting");
    expect(markup).toContain("Homework");
    expect(markup).not.toContain("Current Homework");
    expect(markup).toContain("lg:grid-cols-[minmax(0,1fr)_17rem]");
    const mainColumn = markup.slice(markup.indexOf('class="min-w-0 space-y-4"'), markup.indexOf("<aside"));
    expect(mainColumn).toContain("Session 2");
    expect(mainColumn).toContain("Upcoming Meeting");
    expect(mainColumn).toContain("Homework Status");
    expect(mainColumn).toContain("bg-info-soft/70");
    expect(mainColumn.match(/>Current Session<\/p>/g) ?? []).toHaveLength(2);
    expect(mainColumn).toContain("Session 2: Communication</h2>");
    expect(mainColumn).not.toContain("grid items-stretch gap-4 sm:grid-cols-2");
    expect(mainColumn).not.toContain(">Current Homework</p>");
    expect(mainColumn).not.toContain(">Next Meeting</p>");
    expect(markup).toContain("space-y-4");
    const rightRail = markup.slice(markup.indexOf("<aside"), markup.indexOf("</aside>"));
    expect(rightRail).toContain("Session 2 of 6");
    expect(rightRail).toContain('role="progressbar"');
    expect(rightRail.indexOf("Counseling Progress")).toBeLessThan(rightRail.indexOf("Prepare &amp; Enrich"));
    expect(rightRail.indexOf("Prepare &amp; Enrich")).toBeLessThan(rightRail.indexOf("Case Actions"));
    expect(markup).toContain("Oct 12, 2026, 12:00 PM · Church");
  });

  it("keeps scheduling in the main column and places Assessments after Progress in the right rail", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card,
      assessmentManagement: { assessments: [{} as CounselorAssessment], sessions: [], preferences: {} },
    }));
    const rightRail = markup.slice(markup.indexOf("<aside"), markup.indexOf("</aside>"));
    expect(rightRail).toContain('aria-label="Assessments"');
    expect(markup).toContain(">Settings</button>");
  });

  it("renders the assigned case as read-only during Counselor impersonation", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, {
      card,
      readOnly: true,
      canManageAssessmentSchedule: true,
      canManageAssessmentPreference: true,
      canReopenHomework: true,
    }));
    expect(markup).not.toContain("Schedule Next Session");
    expect(markup).not.toContain("Reopen Homework for");
    expect(markup).not.toContain("Preview PDF");
    expect(markup).not.toContain("Download PDF");
  });

  it("keeps Prepare & Enrich directly after Counseling Status when no Counselor Copy is uploaded", () => {
    const markup = renderToStaticMarkup(createElement(CounselingCoupleDetailPage, { card }));
    expect(markup.indexOf("Counseling Status")).toBeLessThan(markup.indexOf("Prepare &amp; Enrich"));
    expect(markup).not.toContain("Counseling Team");
    expect(markup).toContain("Counselor Copy");
    expect(markup).toContain("No document uploaded.");
    expect(markup).not.toContain("View / Download");
    expect(markup).not.toContain("Couple Version");
    expect(markup).not.toContain("Upload");
    expect(markup).not.toContain("Replace");
  });

  it("shows the concise Counselor Material introduction and existing viewer only when supplied a snapshot", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialTabContent, {
      caseSessionId: "case-session",
      pages: [{ id: "page-1", title: "Guidance", richTextContent: { type: "doc", content: [{ type: "paragraph" }] } }],
    }));

    expect(markup).toContain("Counselor Material");
    expect(markup).toContain("Private session guidance and resources for counselors.");
    expect(markup).toContain("View Counselor Material");
    expect(markup).not.toContain("captured when");
    expect(markup).not.toContain("Later publications");
  });

  it("shows an understandable empty state without the viewer action when no snapshot exists", () => {
    const markup = renderToStaticMarkup(createElement(CounselorMaterialTabContent, { caseSessionId: "case-session", pages: null }));

    expect(markup).toContain("Private session guidance and resources for counselors.");
    expect(markup).toContain("No Counselor Material is available for this Session.");
    expect(markup).not.toContain("View Counselor Material");
    expect(markup).not.toContain("snapshot");
    expect(markup).not.toContain("published when this Session was activated");
  });
});
