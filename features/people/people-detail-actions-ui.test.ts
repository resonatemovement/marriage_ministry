import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/unsaved-changes-provider", () => ({
  useFormUnsavedChanges: () => ({ dirty: false, requestDiscard: vi.fn() }),
  useUnsavedChanges: () => ({ requestDiscard: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ showErrorToast: vi.fn(), showSuccessToast: vi.fn() }));
vi.mock("./detail-actions", () => ({ assignCoach: vi.fn(), assignCounselor: vi.fn(), assignCounselorToCoach: vi.fn(), assignCoupleAsCampusLead: vi.fn(), assignCoupleTeam: vi.fn(), updatePeopleDetail: vi.fn() }));
vi.mock("radix-ui", () => ({ Tooltip: {
  Provider: ({ children }: { children: ReactNode }) => children,
  Root: ({ children }: { children: ReactNode }) => children,
  Trigger: ({ children }: { children: ReactNode }) => children,
  Portal: ({ children }: { children: ReactNode }) => children,
  Content: ({ children }: { children: ReactNode }) => createElement("span", { "data-tooltip-content": true }, children),
} }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SelectContent: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SelectItem: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SelectTrigger: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("button", props, children),
  SelectValue: ({ children, placeholder }: { children?: ReactNode; placeholder?: string }) => children ?? placeholder,
}));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => children,
  SheetContent: ({ children }: { children: ReactNode }) => children,
  SheetDescription: ({ children }: { children: ReactNode }) => children,
  SheetHeader: ({ children }: { children: ReactNode }) => children,
  SheetTitle: ({ children }: { children: ReactNode }) => children,
}));

import { AssignmentForm, PeopleDetailActions } from "./people-detail-actions";
import type { PeopleDetailActionContext } from "./detail-actions-model";
import type { PeopleDetail } from "./detail-model";

const detail = { kind: "group", id: "coach-team", type: "coaches", name: "Hayward Coach Team", campusId: "hayward", campus: "Hayward", members: [], operationalStatuses: [] } as unknown as PeopleDetail;
const counselor = { id: "counselor-team", name: "Hayward Counselor Team", campus: "Hayward", campusId: "hayward", type: "counselor" as const, active: true };
const baseContext: PeopleDetailActionContext = {
  mode: "admin", selfTarget: null, campusLeadTargets: [], eligibleCouples: [], campuses: [], counselorTeams: [], coachTeams: [], eligibleCounselingTeams: [],
  currentCounselorTeam: null, currentCoachTeam: null, currentCounselorTeams: [], currentCoupleTeam: null, currentCoupleAssignmentType: null, coupleCampusId: null, coupleAssignmentReady: false,
};

describe("Assign Counselor presentation", () => {
  it("hides empty tooltip content, disables Assign Counselor, and shows the existing empty state", () => {
    const markup = renderToStaticMarkup(createElement(PeopleDetailActions, { detail, context: { ...baseContext, currentCounselorTeams: [counselor] } }));
    expect(markup).toContain("No eligible counseling teams are currently available.");
    expect(markup).toMatch(/aria-label="Assign Counselor"[^>]*disabled/);
    expect(markup).not.toContain("data-tooltip-content");
  });

  it("disables Assign Coach and uses the same empty state when no same-campus Coach is available", () => {
    const counselorDetail = { ...detail, id: "counselor-team", type: "counselors" } as PeopleDetail;
    const markup = renderToStaticMarkup(createElement(PeopleDetailActions, { detail: counselorDetail, context: baseContext }));
    expect(markup).toContain("No eligible counseling teams are currently available.");
    expect(markup).toMatch(/aria-label="Assign Coach"[^>]*disabled/);
  });

  it("keeps the assignment submit disabled until an eligible Counselor is selected", () => {
    const markup = renderToStaticMarkup(createElement(AssignmentForm, {
      detail, action: "assign-counselor", context: { ...baseContext, counselorTeams: [counselor] },
      submit: vi.fn(), successMessage: "Assigned", onSuccess: vi.fn(),
    }));
    expect(markup).toContain("Hayward Counselor Team");
    expect(markup).toMatch(/type="submit"[^>]*disabled/);
    expect(markup).not.toContain("data-tooltip-content");
  });

  it("does not preselect a Counselor already assigned to the Coach", () => {
    const additionalCounselor = { ...counselor, id: "additional-counselor", name: "Another Counselor Team" };
    const markup = renderToStaticMarkup(createElement(AssignmentForm, {
      detail, action: "assign-counselor", context: { ...baseContext, counselorTeams: [additionalCounselor], currentCounselorTeam: counselor, currentCounselorTeams: [counselor] },
      submit: vi.fn(), successMessage: "Assigned", onSuccess: vi.fn(),
    }));
    expect(markup).toContain("Current Counselors:");
    expect(markup).toContain("Another Counselor Team");
    expect(markup).toMatch(/name="targetGroupId" value=""/);
    expect(markup).toMatch(/type="submit"[^>]*disabled/);
    expect(markup).not.toContain("data-tooltip-content");
  });
});
