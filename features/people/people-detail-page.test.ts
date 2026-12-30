import { createElement, type ImgHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const detailLoaderMocks = vi.hoisted(() => ({ directory: vi.fn(), client: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCurrentCampusLeadOversight: detailLoaderMocks.directory }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: detailLoaderMocks.client }));
vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props as ImgHTMLAttributes<HTMLImageElement>); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./people-detail-actions", () => ({ PeopleDetailActions: ({ onlyEdit }: { onlyEdit?: boolean }) => onlyEdit ? createElement("button", null, "Edit") : null }));
vi.mock("./resend-invitation-button", () => ({ ResendInvitationButton: ({ invitationId }: { invitationId: string }) => createElement("button", { "data-invitation-id": invitationId }, "Resend Invite") }));
vi.mock("./resend-setup-button", () => ({ ResendSetupButton: () => null }));
vi.mock("@/features/counseling-sessions/homework-reopen-button", () => ({ ReopenHomeworkButton: ({ partnerName, viewAnswersHref, canReopen }: { partnerName: string; viewAnswersHref?: string; canReopen: boolean }) => createElement("div", { "data-homework-menu": partnerName, "data-can-reopen": String(canReopen), "data-view-answers": viewAnswersHref ?? "" }, "Homework actions") }));
vi.mock("./relationship-card", () => ({ RelationshipCard: ({ title, rows = [] }: { title: string; rows?: { name: string; metadata: string; href?: string }[] }) => createElement("section", null, createElement("h2", null, title), rows.map((row) => createElement("a", { key: row.name, href: row.href }, `${row.name} ${row.metadata}`))) }));
vi.mock("./team-lifecycle", () => ({ TeamLifecycle: ({ isSuperAdmin }: { isSuperAdmin: boolean }) => isSuperAdmin ? createElement("button", null, "Permanently Delete") : null }));
vi.mock("./person-lifecycle", () => ({ PersonLifecycle: () => null }));
vi.mock("./unassign-counselor-of-record", () => ({ UnassignCounselorOfRecord: () => null }));
vi.mock("./unassign-operational-relationship", () => ({ UnassignOperationalRelationship: () => null }));
vi.mock("./operational-hierarchy", () => ({ OperationalHierarchyDialog: () => createElement("button", null, "View Hierarchy") }));
vi.mock("@/features/onboarding/admin-recovery", () => ({ AdminOnboardingRecovery: ({ readinessVerified, stateEligible }: { readinessVerified: boolean; stateEligible: boolean }) => readinessVerified && stateEligible ? createElement("div", null, createElement("button", null, "Recover Onboarding"), createElement("button", null, "Send Reminder")) : null }));
vi.mock("@/features/prepare-enrich/actions", () => ({ reservePrepareEnrichUpload: vi.fn(), finishPrepareEnrichUpload: vi.fn() }));

import { CoupleIntakeOriginCard, PeopleDetailPage } from "./people-detail-page";
import { getCampusLeadCoupleDetail, getCampusLeadTeamDetail, getPeopleDetail } from "./detail-queries";
import { CoupleSessionsTab } from "./people-detail-page";
import { PrepareEnrichAdminManager } from "@/features/prepare-enrich/admin-manager";
import type { PeopleDetailActionContext } from "./detail-actions-model";
import type { GroupPeopleDetail, PeopleDetailMember } from "./detail-model";
import type { CounselorAssessment } from "@/features/assessments/counselor-management-model";

const assessmentSummaryFixture = {
  id: "assessment-1", title: "Communication Styles", description: null, publishedVersionId: "version-1", publishedVersionNumber: 1,
  systemDefaultSessionId: null, schedule: { id: "schedule-1", sessionId: "session-1", caseSessionId: null, progressionCaseSessionId: null, requiredForProgression: true, source: "system_default" },
  partners: [],
} satisfies CounselorAssessment;

const detail: GroupPeopleDetail = {
  kind: "group",
  id: "couple-1",
  type: "couples",
  name: "Jordan & Casey",
  campusId: "campus-1",
  campus: "Fremont",
  updatedAt: "2026-10-01T12:00:00.000Z",
    members: [
      { id: "partner-1", firstName: "Jordan", lastName: "Smith", name: "Jordan Smith", gender: "male", email: "jordan@example.test", phone: "5105550101", campusId: "campus-1", photoUrl: "https://example.test/jordan.jpg", roles: ["couple"], accountStatus: "Active", accountAccessState: "active_account", onboardingStatus: "Onboarding Complete", onboardingComplete: true },
      { id: "partner-2", firstName: "Casey", lastName: "Smith", name: "Casey Smith", gender: "female", email: "casey@example.test", phone: "5105550102", campusId: "campus-1", photoUrl: null, roles: ["couple"], accountStatus: "Active", accountAccessState: "active_account", onboardingStatus: "Onboarding Complete", onboardingComplete: true },
    ],
  counselingStatus: "active",
  activeAssignmentCount: 1,
  assignmentSummary: "Counselor assigned",
  coachAssignment: null,
  counselorAssignment: "Fremont Counselor Team",
  campusLeadAssignment: null,
  supervisionSummary: "No Coach assigned",
  operationalStatuses: [{ label: "Active", tone: "positive" }],
  assignedCouples: [],
};

const context: PeopleDetailActionContext = {
  mode: "admin",
  selfTarget: null,
  campusLeadTargets: [],
  eligibleCouples: [],
  campuses: [],
  counselorTeams: [],
  coachTeams: [],
  eligibleCounselingTeams: [],
  currentCounselorTeam: { id: "team-1", name: "Fremont Counselor Team", campus: "Fremont", type: "counselor" },
  currentCoachTeam: null,
  currentCounselorTeams: [],
  currentCoupleTeam: null,
  currentCoupleAssignmentType: null,
  coupleCampusId: "campus-1",
  coupleAssignmentReady: true,
};

describe("Admin Couple detail tabs and rail", () => {
  it("renders the existing View Hierarchy entry point for an authorized staff team detail", () => {
    const teamDetail = { ...detail, type: "coaches" as const, name: "Hayward Coach Team", campusId: "hayward", campus: "Hayward" };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail: teamDetail,
      context: null,
      hierarchy: { campuses: [{ id: "hayward", name: "Hayward", campusLeads: [], coaches: [] }] },
      breadcrumbs: [{ label: "People & Teams", href: "/people" }, { label: teamDetail.name, current: true as const }],
      trail: [teamDetail.id],
    }));
    expect(markup).toContain("View Hierarchy");
  });

  it("shares a responsive originating Intake Request card with status, date, and chevron navigation", () => {
    const markup = renderToStaticMarkup(createElement(CoupleIntakeOriginCard, { origin: { id: "request-1", name: "Jordan & Casey", status: "ready_for_review", submittedAt: "2026-12-10T00:00:00Z" } }));
    expect(markup).toContain("Created from Intake Request");
    expect(markup).toContain("Jordan &amp; Casey");
    expect(markup).toContain("Ready for Review");
    expect(markup).toContain("/intake-requests/request-1");
    expect(markup).toContain("›");
    expect(markup).toContain("sm:flex-row");
  });
  it("renders readable Campus Lead aggregates in the shared tabs and sidebar without document access", () => {
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail,
      context: null,
      breadcrumbs: [{ label: "People & Teams", href: "/people" }, { label: detail.name, current: true as const }],
      trail: [detail.id],
      campusProgress: { session: "Session 1 of 6", currentSessionId: "session-1", caseStatus: "active", homework: { assigned: true, submitted: 1, participants: 2 }, assessments: { assigned: 2, submitted: 2 } },
      readOnlySupervisoryView: true,
    }));
    expect(markup).toContain("1/2 submitted");
    expect(markup).toContain("2/2 submitted");
    expect(markup).toContain("Current Session");
    expect(markup).not.toContain("{&quot;assigned&quot;");
    expect(markup).not.toContain("Prepare &amp; Enrich");
    expect(markup).not.toContain("PartnerDetailsEditor");
  });
  it("renders four accessible tabs and keeps concise Couple context in the persistent rail", () => {
    const props = {
      detail,
      breadcrumbs: [{ label: "People & Teams", href: "/people" }, { label: detail.name, current: true as const }],
      trail: [detail.id],
      assessmentManagement: { assessments: [assessmentSummaryFixture], sessions: [], preferences: {} },
      prepareEnrich: { counselingCaseId: "case-1", documents: [] },
      sessionSummary: {
        caseId: "case-1", coupleId: detail.id, coupleName: detail.name, partners: [], status: "active", state: { label: "SESSION 1", detail: "Communication", caseSession: { title: "Communication" }, session: null }, publishedSessions: [], team: { campusLead: null, coach: null, counselor: null }, homework: null, materialSessions: [],
        homeworkSessions: [{ caseSessionId: "case-session-1", sessionId: "session-1", title: "Communication", actualSequence: 1, templateSequence: 1, status: "active" as const, revisionAssigned: true, partners: [{ progressId: "progress-1", profileId: "partner-1", name: "Jordan", status: "submitted" as const }, { progressId: "progress-2", profileId: "partner-2", name: "Casey", status: "not_started" as const }] }],
      } as never,
    };
    const adminMarkup = renderToStaticMarkup(createElement(PeopleDetailPage, { ...props, context }));
    expect(adminMarkup).toContain('role="tablist"');
    expect(adminMarkup).toContain('aria-label="Couple details sections"');
    expect(adminMarkup.match(/role="tab"/g)).toHaveLength(4);
    expect(adminMarkup).toContain("Overview");
    expect(adminMarkup).toContain("Sessions &amp; Homework");
    expect(adminMarkup).toContain("Assessments");
    expect(adminMarkup).toContain("Prepare &amp; Enrich");
    expect(adminMarkup).toContain("Counseling: In Progress");
    expect(adminMarkup).toContain("Current Session");
    expect(adminMarkup).toContain("SESSION 1: Communication");
    expect((adminMarkup.match(/Communication/g) ?? [])).toHaveLength(1);
    expect(adminMarkup).toContain("0 of 1 required complete");
    expect(adminMarkup).not.toContain("Communication Styles");
    expect(adminMarkup).toContain('role="tabpanel"');
    expect(adminMarkup).toContain('role="tabpanel" aria-labelledby');
    expect(adminMarkup).not.toContain("Counseling Status</p>");
    expect(adminMarkup).toContain("Jordan Smith");
    expect(adminMarkup).toContain("Casey Smith");
    expect(adminMarkup).toContain("size-20 rounded-full");
    expect(adminMarkup).not.toContain("View Homework");

    const nonAdminMarkup = renderToStaticMarkup(createElement(PeopleDetailPage, { ...props, context: null }));
    expect(nonAdminMarkup).not.toContain('role="tablist"');
    expect(nonAdminMarkup).not.toContain("Communication Styles");
  });

  it("preserves Prepare & Enrich document slots and upload actions in separate cards", () => {
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail,
      context,
      breadcrumbs: [{ label: "People & Teams", href: "/people" }, { label: detail.name, current: true }],
      trail: [detail.id],
      prepareEnrich: {
        counselingCaseId: "case-1",
        documents: [{ id: "document-1", slot: "counselor", fileName: "counselor.pdf", contentType: "application/pdf", sizeBytes: 12 }],
      },
    }));
    expect(markup).not.toContain("Counselor Version");
    const managerMarkup = renderToStaticMarkup(createElement(PrepareEnrichAdminManager, {
      coupleGroupId: detail.id,
      counselingCaseId: "case-1",
      documents: [{ id: "document-1", slot: "counselor", fileName: "counselor.pdf", contentType: "application/pdf", sizeBytes: 12 }],
    }));
    expect(managerMarkup).toContain("Counselor Version");
    expect(managerMarkup).toContain("Couple Version");
    expect(managerMarkup).toContain("counselor.pdf");
    expect(managerMarkup).toContain(">Replace<");
    expect(managerMarkup).toContain(">Upload<");
    expect(markup).toContain('aria-label="Couple details sections"');
  });

  it("shows per-partner Homework status in the Sessions tab without adding an Admin review link", () => {
    const sessionSummary = {
      homeworkSessions: [{ caseSessionId: "case-session-1", sessionId: "session-1", title: "Communication", actualSequence: 1, templateSequence: 1, status: "active" as const, revisionAssigned: true, partners: [{ progressId: "progress-1", profileId: "partner-1", name: "Jordan Smith", status: "submitted" as const }, { progressId: "progress-2", profileId: "partner-2", name: "Casey Smith", status: "not_started" as const }] }],
    } as never;
    const markup = renderToStaticMarkup(createElement(CoupleSessionsTab, { sessionSummary }));
    expect(markup).toContain("Session 1: Communication");
    expect(markup).not.toContain("Sessions &amp; Homework</h2>");
    expect(markup).toContain("Counseling: Current");
    expect(markup).not.toContain("Counseling sequence");
    expect(markup).toContain("Jordan Smith");
    expect(markup).toContain("Casey Smith");
    expect(markup).toContain("Submitted");
    expect(markup).toContain("Not Started");
    expect(markup).not.toContain("View Homework");
  });

  it("uses the shared per-partner Homework action menu for eligible submitted Admin rows", () => {
    const sessionSummary = {
      caseId: "case-1",
      status: "active",
      state: { caseSession: { id: "case-session-1" } },
      homeworkSessions: [{ caseSessionId: "case-session-1", sessionId: "session-1", title: "Communication", actualSequence: 1, templateSequence: 1, status: "active" as const, revisionAssigned: true, partners: [{ progressId: "progress-1", profileId: "partner-1", name: "Jordan Smith", status: "submitted" as const }, { progressId: "progress-2", profileId: "partner-2", name: "Casey Smith", status: "submitted" as const }] }],
    } as never;
    const markup = renderToStaticMarkup(createElement(CoupleSessionsTab, { sessionSummary, canReopenHomework: true }));
    expect(markup).toContain('data-homework-menu="Jordan Smith"');
    expect(markup).toContain('data-homework-menu="Casey Smith"');
    expect(markup.match(/data-can-reopen="true"/g)).toHaveLength(2);
    expect(markup).toContain('/workspace/cases/case-1/homework/progress-1');
  });

  it("does not offer reopening for completed Sessions, non-submitted partners, or an ineligible case", () => {
    const completedSession = { caseId: "case-1", status: "active", state: { caseSession: { id: "other-session" } }, homeworkSessions: [{ caseSessionId: "case-session-1", sessionId: "session-1", title: "Communication", actualSequence: 1, templateSequence: 1, status: "completed" as const, revisionAssigned: true, partners: [{ progressId: "progress-1", profileId: "partner-1", name: "Jordan Smith", status: "submitted" as const }, { progressId: "progress-2", profileId: "partner-2", name: "Casey Smith", status: "not_started" as const }] }] } as never;
    const markup = renderToStaticMarkup(createElement(CoupleSessionsTab, { sessionSummary: completedSession, canReopenHomework: true }));
    expect(markup).toContain('data-homework-menu="Jordan Smith"');
    expect(markup).toContain('data-can-reopen="false"');
    expect(markup).not.toContain('data-can-reopen="true"');
    const ineligibleMarkup = renderToStaticMarkup(createElement(CoupleSessionsTab, { sessionSummary: completedSession, canReopenHomework: false }));
    expect(ineligibleMarkup).toContain('data-homework-menu="Jordan Smith"');
    expect(ineligibleMarkup).toContain('data-can-reopen="false"');
  });

  it("only shows a separate counseling sequence when it differs from the program Session number", () => {
    const markup = renderToStaticMarkup(createElement(CoupleSessionsTab, { sessionSummary: {
      homeworkSessions: [{ caseSessionId: "case-session-2", sessionId: "session-2", title: "Repair", actualSequence: 3, templateSequence: 2, status: "completed", revisionAssigned: false, partners: [] }],
    } as never }));
    expect(markup).toContain("Session 2: Repair");
    expect(markup).toContain("Counseling sequence: Session 3");
    expect(markup).toContain("Counseling: Completed");
    expect(markup).toContain("No Homework assignment for this Session.");
  });

  it("keeps Super Admin deletion discoverable in the danger area", () => {
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail,
      context,
      breadcrumbs: [{ label: detail.name, current: true }],
      trail: [detail.id],
      isSuperAdmin: true,
    }));
    const danger = markup.slice(markup.indexOf("Danger Zone"));
    expect(danger).toContain("Permanently Delete");
  });
});

describe("Coach team detail scope presentation", () => {
  it("consolidates supervised Counselors into one card with their authorized Case count", () => {
    const coachDetail = { ...detail, id: "coach-team", type: "coaches" as const, name: "James & Gina Jacobs", counselingStatus: null, activeAssignmentCount: 1, assignmentSummary: "Ann Johnson & James Bond", supervisionSummary: "John & Stacy Wu", coachAssignment: null, counselorAssignment: null, campusLeadAssignment: null, assignedCouples: [] };
    const contextWithCounselor = { ...context, currentCounselorTeams: [{ id: "counselor-team", name: "John & Stacy Wu", campus: "Fremont", type: "counselor" as const }] };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail: coachDetail,
      context: contextWithCounselor,
      isSuperAdmin: true,
      breadcrumbs: [{ label: "People & Teams", href: "/people" }, { label: coachDetail.name, current: true }],
      trail: [coachDetail.id],
      oversightProgress: [{ teamId: coachDetail.id, teamName: coachDetail.name, caseId: "direct-case", coupleId: "couple", coupleName: "Ann Johnson & James Bond", caseStatus: "matched", sessionProgress: "Initial Meeting", nextMeetingAt: null, homeworkStatus: "Not assigned" }],
      oversightChildren: [{ id: "counselor-team", name: "John & Stacy Wu", campus: "Fremont", href: "/people/counselor-team", role: "Counselor", cases: [{}, {}, {}], children: [] }] as never,
    }));

    expect((markup.match(/>Counselors</g) ?? [])).toHaveLength(1);
    expect(markup).not.toContain("Supervised Counselor Teams");
    expect(markup).toContain("John &amp; Stacy Wu Counselor · Fremont · 3 Couples");
    expect(markup).toContain('href="/people/counselor-team?trail=');
    expect(markup).toContain("Ann Johnson &amp; James Bond");
    const membersStart = markup.indexOf("Coach Members");
    const progressStart = markup.indexOf(">Counseling Progress<");
    expect(membersStart).toBeGreaterThan(0);
    expect(progressStart).toBeGreaterThan(membersStart);
    const header = markup.slice(0, membersStart);
    expect(header).toContain("flex flex-wrap items-center justify-between gap-3 px-5 py-4");
    expect(header).toContain("Fremont · Updated");
    expect(header).toContain(">Active<");
    expect(header).toContain(">Edit</button></div></div></section>");
    const members = markup.slice(membersStart, progressStart);
    expect(members).toContain("grid-cols-1 gap-3 @min-[32rem]:grid-cols-2");
    expect(members.match(/size-40 rounded-full/g)).toHaveLength(1);
    expect(members).toContain("size-40 sm:size-[200px]");
    expect(members).toContain('src="https://example.test/jordan.jpg"');
    expect(members).toContain('width="200" height="200"');
    expect(members).toContain("jordan@example.test");
    expect(members).toContain("(510) 555-0101");
    expect(members).toContain("Account: Active");
    expect(members).toContain("Onboarding: Complete");
    expect(members).toContain("Permanently Delete");
    expect(members).toContain("Team members are ready");
    expect(markup).toContain("Meetings &amp; Reminders");
    expect(markup).toContain("Assigned Couples");

    const readOnlyMarkup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail: coachDetail, context: null, breadcrumbs: [], trail: [], readOnlySupervisoryView: true, isSuperAdmin: true,
    }));
    expect(readOnlyMarkup).not.toContain(">Edit</button>");
    expect(readOnlyMarkup).not.toContain("Permanently Delete");
  });
});

describe("shared counseling team profile", () => {
  it.each([
    ["counselors", "Counselor", "Counselor Members"],
    ["campus_leads", "Campus Lead", "Campus Lead Members"],
  ] as const)("renders the compact %s profile with only its direct progress", (type, title, memberTitle) => {
    const team = { ...detail, type, id: "direct-team", name: "Stored Team Label" };
    const progress = { teamId: team.id, teamName: team.name, caseId: "direct", coupleId: "couple-1", coupleName: "Direct Couple", caseStatus: "active", sessionProgress: "Session 2 of 8", nextMeetingAt: null, homeworkStatus: "Complete" };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail: team, breadcrumbs: [], trail: [], isSuperAdmin: true,
      context,
      oversightProgress: [progress, { ...progress, teamId: "child-team", caseId: "supervised", coupleName: "Supervised Couple" }],
    }));

    expect(markup).toContain(`>${title} Team<`);
    expect(markup).toContain("flex flex-wrap items-center justify-between gap-3 px-5 py-4");
    expect(markup).toContain(`>${memberTitle}<`);
    expect(markup).toContain("grid-cols-1 gap-3 @min-[32rem]:grid-cols-2");
    expect(markup.match(/size-40 rounded-full/g)).toHaveLength(1);
    expect(markup).toContain("size-40 sm:size-[200px]");
    expect(markup).toContain('width="200" height="200"');
    expect(markup).toContain("Jordan Smith");
    expect(markup).toContain("Casey Smith");
    expect(markup).toContain("Permanently Delete");
    expect(markup).toContain("Team members are ready");
    expect(markup.indexOf(memberTitle)).toBeLessThan(markup.indexOf(">Counseling Progress<"));
    expect(markup.match(/>Counseling Progress</g)).toHaveLength(1);
    expect(markup).toContain("Direct Couple");
    expect(markup).not.toContain("Supervised Couple");
    expect(markup).toContain("Assigned Couples");
    if (type === "campus_leads") expect(markup).not.toContain('href="/people/child-team?trail=');
  });
});

describe("read-only supervisory team detail", () => {
  it("reuses member cards while omitting administrative and Couple assignment controls", () => {
    const team: GroupPeopleDetail = {
      ...detail,
      id: "counselor-team",
      type: "counselors",
      name: "John & Stacy Wu",
      assignedCouples: [],
      members: [{
        id: "john", firstName: "John", lastName: "Wu", name: "John Wu", gender: "male", email: "john@example.test", phone: "5105550101", campusId: "campus-1", photoPath: "john.jpg", roles: ["counselor"], accountStatus: "Active", accountAccessState: "active_account", onboardingStatus: "Onboarding Complete", onboardingComplete: true, photoUrl: "https://photos.example.test/john.jpg",
      }],
    };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, {
      detail: team,
      context: null,
      breadcrumbs: [{ label: "Workspace", href: "/workspace" }, { label: "Counselors" }, { label: team.name, current: true }],
      trail: [],
      isSuperAdmin: true,
      readOnlySupervisoryView: true,
    }));

    expect(markup).toContain("Counselor Members");
    expect(markup).toContain("John Wu");
    expect(markup).toContain("john@example.test");
    expect(markup).toContain("(510) 555-0101");
    expect(markup).toContain('src="https://photos.example.test/john.jpg"');
    expect(markup).toContain("Onboarding: Complete");
    expect(markup).toContain("size-40 rounded-full");
    expect(markup).toContain("@min-[32rem]:grid-cols-2");
    expect(markup).not.toContain("Permanently Delete");
    expect(markup).not.toContain("Assigned Couples");
    expect(markup).not.toContain("Assign");
  });
});

describe("Campus Lead invitation and onboarding action parity", () => {
  const campusLeadContext = { ...context, mode: "campus_lead" as const };
  const pendingMember: PeopleDetailMember = { id: "invite-1", invitationId: "invite-1", pending: true, firstName: "Lynda", lastName: "Carter", name: "Lynda Carter", email: "lynda@example.test", phone: null, gender: null, campusId: "campus-1", roles: [], accountStatus: "Invitation Sent", accountAccessState: "pending_invitation", onboardingStatus: "Invitation Pending", onboardingComplete: false, onboardingMissing: [], photoUrl: null };
  const incompleteMember: PeopleDetailMember = { id: "adam", firstName: "Adam", lastName: "West", name: "Adam West", email: "adam@example.test", phone: null, gender: null, campusId: "campus-1", roles: ["coach"], accountStatus: "Active", accountAccessState: "active_account", onboardingStatus: "Onboarding Incomplete", onboardingComplete: false, onboardingMissing: ["profile photo"], onboardingReadinessVerified: true, onboardingStateEligible: true, onboardingCompletionEligible: false, photoUrl: null };
  const completeMember = { ...incompleteMember, id: "adam-complete", onboardingStatus: "Onboarding Complete", onboardingComplete: true, onboardingMissing: [], onboardingCompletionEligible: true };

  it("shows pending Campus Lead invitation editing to Admin and Super Admin only", () => {
    const target: GroupPeopleDetail = { ...detail, id: "lead-team", type: "campus_leads", members: [pendingMember] };
    for (const isSuperAdmin of [false, true]) {
      const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: { ...context, mode: "admin" }, isSuperAdmin, breadcrumbs: [], trail: [] }));
      expect(markup).toContain("Edit Details");
      expect(markup).toContain("Resend Invite");
    }
    const campusMarkup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: campusLeadContext, breadcrumbs: [], trail: [] }));
    expect(campusMarkup).not.toContain("Edit Details");
  });

  it.each([
    ["couples", "Partners"],
    ["coaches", "Coach Members"],
    ["counselors", "Counselor Members"],
  ] as const)("shows only the eligible pending/incomplete actions for Campus Lead %s", (type, heading) => {
    const target: GroupPeopleDetail = { ...detail, id: `${type}-1`, type, name: "Adam West & Lynda Carter", members: [incompleteMember, pendingMember] };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: campusLeadContext, breadcrumbs: [], trail: [] }));
    expect(markup).toContain(heading);
    expect(markup).toContain('data-invitation-id="invite-1"');
    expect(markup).toContain("Resend Invite");
    expect(markup).toContain("Edit Details");
    expect(markup).toContain("Recover Onboarding");
    expect(markup).toContain("Send Reminder");
  });

  it.each([
    ["couples", "couple"],
    ["coaches", "coach"],
    ["counselors", "counselor"],
  ] as const)("omits invitation and recovery actions for completed Campus Lead %s", (type, role) => {
    const target: GroupPeopleDetail = { ...detail, id: `complete-${type}`, type, members: [{ ...completeMember, roles: [role] }, { ...completeMember, id: "lynda", name: "Lynda Carter", roles: [role] }] };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: campusLeadContext, breadcrumbs: [], trail: [] }));
    expect(markup).toContain("Onboarding: Complete");
    expect(markup).not.toContain("Resend Invite");
    expect(markup).toContain("Edit Details");
    expect(markup).not.toContain("Recover Onboarding");
    expect(markup).not.toContain("Send Reminder");
  });

  it("keeps Campus Lead actions out of View As read-only detail", () => {
    const target: GroupPeopleDetail = { ...detail, id: "view-as-team", type: "counselors", members: [incompleteMember, pendingMember] };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: null, breadcrumbs: [], trail: [], readOnlySupervisoryView: true }));
    expect(markup).not.toContain("Resend Invite");
    expect(markup).not.toContain("Edit Details");
    expect(markup).not.toContain("Recover Onboarding");
    expect(markup).not.toContain("Send Reminder");
  });

  it("does not expose resend or recovery actions for Campus Lead team members", () => {
    const campusLeadMember: PeopleDetailMember = { ...incompleteMember, id: "campus-lead", roles: ["campus_lead"] };
    const target: GroupPeopleDetail = { ...detail, id: "campus-lead-team", type: "campus_leads", members: [campusLeadMember, pendingMember] };
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: target, context: campusLeadContext, breadcrumbs: [], trail: [] }));
    expect(markup).not.toContain("Resend Invite");
    expect(markup).not.toContain("Edit Details");
    expect(markup).not.toContain("Recover Onboarding");
    expect(markup).not.toContain("Send Reminder");
  });
});

describe("Admin and Super Admin direct assignment detail loading", () => {
  it.each(["coach_team", "counselor_team", "campus_lead_team"] as const)("keeps %s direct list and count aligned with the active case query", async (groupType) => {
    const assignment = { id: "assignment-1", started_at: "2026-12-17", counseling_case: { id: "case-1", status: "active", couple_group: { id: "bond-johnson", name: "Old label", campus: { name: "Hayward" }, group_members: [{ ended_at: null, profile: { first_name: "James", last_name: "Bond", gender: "male" } }, { ended_at: null, profile: { first_name: "Ann", last_name: "Johnson", gender: "female" } }] } } };
    const group = { id: "team-1", group_type: groupType, name: "Team", updated_at: "2026-12-17", campus: { id: "campus-1", name: "Hayward" }, group_members: [], intake_requests: null };
    const data: Record<string, unknown> = { groups: group, profiles: null, invitations: [], case_assignments: [assignment], supervision_assignments: [] };
    detailLoaderMocks.client.mockResolvedValue({ from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, is: () => query,
        maybeSingle: async () => ({ data: data[table], error: null }),
        then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: data[table], error: null }),
      };
      return query;
    } });
    const loaded = await getPeopleDetail("team-1");
    expect(loaded?.kind).toBe("group");
    if (!loaded || loaded.kind !== "group") throw new Error("Expected group detail");
    expect(loaded.assignedCouples).toMatchObject([{ id: "bond-johnson", caseId: "case-1", name: "James Bond & Ann Johnson" }]);
    expect(loaded.activeAssignmentCount).toBe(1);
    expect(loaded.assignmentSummary).toBe("James Bond & Ann Johnson");
    for (const isSuperAdmin of [false, true]) {
      const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: loaded, context: { ...context, mode: "admin" }, isSuperAdmin, breadcrumbs: [], trail: [] }));
      expect(markup).toContain("Assigned Couples");
      expect(markup).toContain("James Bond &amp; Ann Johnson");
    }
    data.case_assignments = [];
    const afterReassignment = await getPeopleDetail("team-1");
    expect(afterReassignment?.kind === "group" && afterReassignment.assignedCouples).toEqual([]);
    expect(afterReassignment?.kind === "group" && afterReassignment.activeAssignmentCount).toBe(0);
  });
});

describe("Campus Lead detail loader and rendered member parity", () => {
  const pending = { invitation_id: "invite-lynda", first_name: "Lynda", last_name: "Carter", email: "lynda@example.test", status: "pending" as const };
  const metadata = { ...pending, last_delivery_succeeded_at: "2026-12-17T19:01:59Z", delivery_error_category: null };

  it.each(["coaches", "counselors"] as const)("keeps original %s order through pending and registered detail rendering", async (type) => {
    const team = { team_id: "team-order", team_type: type === "coaches" ? "coach_team" : "counselor_team", campus_id: "campus-1", team_name: "Peggy Rogers & Steve Rogers", active_member_count: 1, updated_at: "2026-12-18T00:00:00Z",
      active_members: [{ profile_id: "peggy", member_position: 2, first_name: "Peggy", last_name: "Rogers", email: "peggy@example.test", phone: null, photo_path: null, photo_url: null, account_status: "active", onboarding_completed_at: "2026-12-18T00:00:00Z" }],
      pending_invitations: [{ invitation_id: "steve-invite", member_position: 1, first_name: "Steve", last_name: "Rogers", email: "steve@example.test", status: "pending" as const }] };
    detailLoaderMocks.directory.mockResolvedValue({ rows: [], teams: [team] });
    detailLoaderMocks.client.mockResolvedValue({ rpc: async () => ({ data: [{ ...team.pending_invitations[0], resend_eligible: true, last_delivery_succeeded_at: null, delivery_error_category: null }], error: null }) });
    const loaded = await getCampusLeadTeamDetail("team-order", { ...detail, id: "team-order", type, campusId: "campus-1" });
    expect(loaded?.name).toBe("Steve & Peggy Rogers");
    expect(loaded?.members.map(({ name }) => name)).toEqual(["Steve Rogers", "Peggy Rogers"]);
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: loaded!, context: { ...context, mode: "campus_lead" }, breadcrumbs: [], trail: [] }));
    expect(markup.indexOf(">Steve Rogers</h3>")).toBeLessThan(markup.indexOf(">Peggy Rogers</h3>"));
    expect(markup).toContain("Waiting on Second Member");
    expect(markup).toContain("Resend Invite");
    expect(markup).toContain("Reorder Members");
    const registered = { ...team, active_member_count: 2, pending_invitations: [], active_members: [team.active_members[0], { ...team.active_members[0], profile_id: "steve", member_position: 1, first_name: "Steven", email: "steve@example.test" }] };
    detailLoaderMocks.directory.mockResolvedValue({ rows: [], teams: [registered] });
    const complete = await getCampusLeadTeamDetail("team-order", { ...detail, id: "team-order", type, campusId: "campus-1" });
    expect(complete?.name).toBe("Steven & Peggy Rogers");
    expect(complete?.members.map(({ name }) => name)).toEqual(["Steven Rogers", "Peggy Rogers"]);
  });

  it.each(["coaches", "counselors"] as const)("uses authorized direct %s assignments for the list and count while excluding supervised cases", async (type) => {
    const teamId = "team-1";
    const direct = { couple_group_id: "bond-johnson", couple_name: "James Bond & Ann Johnson", counseling_case_id: "case-1", case_status: "active", campus_ids: ["hayward"], campus_names: ["Hayward"], assigned_teams: [{ team_id: teamId, assignment_type: "counselor" }] };
    const supervised = { ...direct, couple_group_id: "supervised-couple", couple_name: "Supervised Couple", counseling_case_id: "case-2", assigned_teams: [{ team_id: "counselor-child", assignment_type: "counselor" }] };
    const team = { team_id: teamId, team_type: type === "coaches" ? "coach_team" : "counselor_team", campus_id: "campus-1", team_name: "Adam West & Lynda Carter", active_member_count: 1, active_members: [{ profile_id: "adam", first_name: "Adam", last_name: "West", email: "adam@example.test", phone: null, photo_path: null, photo_url: null, account_status: "active", onboarding_completed_at: "2026-12-17T19:00:00Z" }], pending_invitations: [pending] };
    detailLoaderMocks.client.mockResolvedValue({ rpc: async () => ({ data: [metadata], error: null }) });
    detailLoaderMocks.directory.mockResolvedValue({ teams: [team], rows: [direct, direct, supervised] });
    const stale = { ...detail, id: teamId, type, campusId: "campus-1", assignedCouples: [], activeAssignmentCount: 0, assignmentSummary: "No active assignments", supervisionSummary: type === "coaches" ? "Child Counselor" : "No Coach Assigned" };
    const loaded = await getCampusLeadTeamDetail(teamId, stale);
    expect(loaded?.assignedCouples).toMatchObject([{ id: "bond-johnson", caseId: "case-1", name: "James Bond & Ann Johnson", campus: "Hayward" }]);
    expect(loaded?.activeAssignmentCount).toBe(1);
    expect(loaded?.assignmentSummary).toBe("James Bond & Ann Johnson");
    expect(loaded?.supervisionSummary).toBe(stale.supervisionSummary);
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: loaded!, context: { ...context, mode: "campus_lead" }, breadcrumbs: [], trail: [] }));
    const assigned = markup.slice(markup.indexOf(">Assigned Couples<"), markup.indexOf(">Assigned Couples<") + 1600);
    expect(assigned).toContain("James Bond &amp; Ann Johnson");
    expect(assigned).not.toContain("Supervised Couple");
    expect(markup).toContain("Waiting on Second Member");
    expect(markup).toContain("Resend Invite");

    detailLoaderMocks.directory.mockResolvedValue({ teams: [team], rows: [supervised] });
    const unassigned = await getCampusLeadTeamDetail(teamId, stale);
    expect(unassigned?.assignedCouples).toEqual([]);
    expect(unassigned?.activeAssignmentCount).toBe(0);
    expect(unassigned?.supervisionSummary).toBe(stale.supervisionSummary);

    detailLoaderMocks.directory.mockResolvedValue({ teams: [team], rows: [{ ...direct, assigned_teams: [{ team_id: "new-team", assignment_type: "counselor" }] }] });
    const reassigned = await getCampusLeadTeamDetail(teamId, stale);
    expect(reassigned?.assignedCouples).toEqual([]);
    expect(reassigned?.activeAssignmentCount).toBe(0);
  });

  it.each(["coaches", "counselors"] as const)("keeps both %s cards and readiness when resend metadata is empty", async (type) => {
    detailLoaderMocks.directory.mockResolvedValue({ rows: [], teams: [{ team_id: "team-1", team_type: type === "coaches" ? "coach_team" : "counselor_team", campus_id: "campus-1", team_name: "Pending Team", active_member_count: 1, updated_at: "2026-12-17T19:00:00Z", active_members: [{ profile_id: "adam", first_name: "Adam", last_name: "West", email: "adam@example.test", phone: null, photo_path: null, photo_url: null, account_status: "active", onboarding_completed_at: "2026-12-17T19:00:00Z" }], pending_invitations: [pending] }] });
    detailLoaderMocks.client.mockResolvedValue({ rpc: async () => ({ data: [], error: null }) });
    const loaded = await getCampusLeadTeamDetail("team-1", { ...detail, id: "team-1", type, name: "Pending Team", campusId: "campus-1" });
    expect(loaded).not.toBeNull();
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: loaded!, context: { ...context, mode: "campus_lead" }, breadcrumbs: [], trail: [] }));
    expect(markup).toContain(">Adam West</h3>");
    expect(markup).toContain(">Lynda Carter</h3>");
    expect(markup).toContain("Waiting on Second Member");
    expect(markup).not.toContain("Resend Invite");

    detailLoaderMocks.client.mockResolvedValue({ rpc: async () => ({ data: [metadata], error: null }) });
    const eligible = await getCampusLeadTeamDetail("team-1", { ...detail, id: "team-1", type, name: "Pending Team", campusId: "campus-1" });
    const eligibleMarkup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: eligible!, context: { ...context, mode: "campus_lead" }, breadcrumbs: [], trail: [] }));
    expect(eligibleMarkup).toContain(">Adam West</h3>");
    expect(eligibleMarkup).toContain(">Lynda Carter</h3>");
    expect(eligibleMarkup).toContain("Waiting on Second Member");
    expect(eligibleMarkup).toContain('data-invitation-id="invite-lynda"');
  });

  it("loads a Couple pending partner and renders both cards with the resend action", async () => {
    detailLoaderMocks.client.mockResolvedValue({
      rpc: async (name: string) => name === "get_campus_lead_couple_detail"
        ? { data: [{ campus_id: "campus-1", campus_name: "Fremont", couple_name: "Adam West & Lynda Carter", group_updated_at: "2026-12-17T19:00:00Z", partners: [{ id: "adam", first_name: "Adam", last_name: "West", email: "adam@example.test", phone: null, photo_path: null, account_status: "active", onboarding_completed_at: "2026-12-17T19:00:00Z" }], counselor: null, case_status: "matched", session_progress: "Initial Meeting", current_session_id: null, homework_completion: { assigned: false, submitted: 0, participants: 2 }, assessment_completion: { assigned: 0, submitted: 0 } }], error: null }
        : name === "get_authorized_couple_campuses" ? { data: [{ couple_group_id: "couple-1", campus_id: "campus-1", campus_name: "Fremont" }, { couple_group_id: "couple-1", campus_id: "campus-2", campus_name: "Hayward" }], error: null }
          : { data: [{ ...metadata, resend_eligible: true, campus_id: "campus-2" }], error: null },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
    });
    const loaded = await getCampusLeadCoupleDetail("couple-1");
    expect(loaded).not.toBeNull();
    const markup = renderToStaticMarkup(createElement(PeopleDetailPage, { detail: loaded!.detail, campusProgress: loaded!.progress, context: { ...context, mode: "campus_lead" }, breadcrumbs: [], trail: [] }));
    expect(markup).toContain(">Adam West</h3>");
    expect(markup).toContain(">Lynda Carter</h3>");
    expect(markup).toContain("Partner setup incomplete");
    expect(markup).toContain("Fremont · Hayward");
    expect(markup).toContain('data-invitation-id="invite-lynda"');
  });

  it("uses the shared current team name resolver for a Campus Lead Couple assignment summary", async () => {
    detailLoaderMocks.client.mockResolvedValue({
      rpc: async (name: string) => name === "get_campus_lead_couple_detail"
        ? { data: [{ campus_id: "campus-1", campus_name: "Fremont", couple_name: "Case Couple", group_updated_at: "2026-12-17T19:00:00Z", partners: [], counselor: { assignment_type: "counselor", team_id: "counselor-team", team_name: "Stale Counselor Name" }, case_status: "matched", session_progress: "Initial Meeting", current_session_id: null, homework_completion: { assigned: false, submitted: 0, participants: 2 }, assessment_completion: { assigned: 0, submitted: 0 } }], error: null }
        : { data: [{ couple_group_id: "couple-1", campus_id: "campus-1", campus_name: "Fremont" }], error: null },
      from: (table: string) => table === "groups"
        ? { select: () => ({ in: async () => ({ data: [{ id: "counselor-team", name: "Stale Counselor Name", group_type: "counselor_team", group_members: [
          { ended_at: null, member_position: 1, profile: { first_name: "Steve", last_name: "Rogers", email: "steve@example.test" } },
          { ended_at: null, member_position: 2, profile: { first_name: "Peggy", last_name: "Rogers", email: "peggy@example.test" } },
        ] }], error: null }) }) }
        : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) },
    });
    const loaded = await getCampusLeadCoupleDetail("couple-1");

    expect(loaded?.detail.counselorAssignment).toBe("Steve & Peggy Rogers");
    expect(loaded?.detail.assignmentSummary).toBe("Steve & Peggy Rogers");
  });
});
