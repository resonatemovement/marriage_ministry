import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./detail-actions", () => ({ assignCoach: vi.fn(), assignCounselor: vi.fn(), assignCounselorToCoach: vi.fn(), assignCoupleAsCampusLead: vi.fn(), assignCoupleTeam: vi.fn(), updatePeopleDetail: vi.fn() }));
vi.mock("@/components/unsaved-changes-provider", () => ({ useFormUnsavedChanges: () => ({ dirty: false, requestDiscard: vi.fn() }), useUnsavedChanges: () => ({ requestDiscard: vi.fn() }) }));

import { AssignmentForm } from "./people-detail-actions";

describe("AssignmentForm rendering", () => {
  it("renders selected assignment and nonempty team options without a runtime error", () => {
    const team = { id: "team-1", name: "A Very Long Campus Counseling Team Name", campus: "Fremont", campusId: "campus-1", type: "coach" as const };
    const detail = { kind: "group" as const, id: "couple-1", type: "couples" as const, name: "Couple", campusId: "campus-1", campus: "Fremont", updatedAt: "2026-12-17", members: [], counselingStatus: null, activeAssignmentCount: 0, assignmentSummary: "", coachAssignment: null, counselorAssignment: null, campusLeadAssignment: null, supervisionSummary: "", operationalStatuses: [], assignedCouples: [] };
    const context = { mode: "campus_lead" as const, selfTarget: null, campusLeadTargets: [], eligibleCouples: [], campuses: [], counselorTeams: [], coachTeams: [], eligibleCounselingTeams: [team], currentCounselorTeam: null, currentCoachTeam: null, currentCounselorTeams: [], currentCoupleTeam: team, currentCoupleAssignmentType: "coach" as const, coupleCampusId: "campus-1", coupleAssignmentReady: true };

    const markup = renderToStaticMarkup(createElement(AssignmentForm, { detail, action: "reassign-team", context, submit: async () => ({ success: true as const }), successMessage: "Saved", onSuccess: vi.fn() }));
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('name="targetGroupId" value="group:team-1"');
  });
});
