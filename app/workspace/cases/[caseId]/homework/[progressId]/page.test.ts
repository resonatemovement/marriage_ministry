import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCard: vi.fn(async (): Promise<{ caseId: string; partners: { id: string; firstName: string; name: string }[] } | null> => ({ caseId: "assigned-case", partners: [{ id: "partner", firstName: "Alex", name: "Alex Example" }] })),
  getReview: vi.fn(async () => ({ caseId: "assigned-case", profileId: "partner" })),
  getViewAsReview: vi.fn(async () => ({ caseId: "assigned-case", profileId: "partner" })),
  identity: { id: "multi-role", displayName: "Test Multi Role", roles: ["super_admin", "coach"], workspaces: ["admin", "coach"], isImpersonating: false },
  workspace: "coach" as "coach" | "campus_lead",
  campusAccess: vi.fn(async (): Promise<{ kind: "direct" | "supervisory"; teamId: string } | null> => ({ kind: "direct", teamId: "lead-team" })),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not found"); }), redirect: vi.fn((href: string) => { throw new Error(`redirect:${href}`); }) }));
vi.mock("@/lib/auth/session", () => ({ requireActiveWorkspace: vi.fn(async () => ({ identity: mocks.identity, workspace: mocks.workspace })) }));
vi.mock("@/features/counseling-sessions/view-as-scope", () => ({ getImpersonatedCampusLeadCaseAccess: mocks.campusAccess }));
vi.mock("@/features/counseling-sessions/queries", () => ({ getCounselingSessionCard: mocks.getCard, getCounselorSubmittedHomeworkReview: mocks.getReview }));
vi.mock("@/features/counseling-sessions/view-as-homework-review", () => ({ getViewAsCounselorSubmittedHomeworkReview: mocks.getViewAsReview }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: () => null }));
vi.mock("@/features/counseling-sessions/submitted-homework-review-page", () => ({ SubmittedHomeworkReviewPage: () => null }));

import SubmittedHomeworkReviewRoute from "./page";

describe("Submitted Homework review Coach scope", () => {
  it("uses the active Coach workspace when resolving the Case for a multi-role account", async () => {
    await SubmittedHomeworkReviewRoute({ params: Promise.resolve({ caseId: "assigned-case", progressId: "submitted-progress" }) });

    expect(mocks.getCard).toHaveBeenCalledWith("assigned-case", "coach");
    expect(mocks.getReview).toHaveBeenCalledWith("submitted-progress");
  });

  it("uses the selected Counselor loader during View as User", async () => {
    mocks.getReview.mockClear();
    mocks.getViewAsReview.mockClear();
    mocks.identity.isImpersonating = true;
    await SubmittedHomeworkReviewRoute({ params: Promise.resolve({ caseId: "assigned-case", progressId: "submitted-progress" }) });

    expect(mocks.getViewAsReview).toHaveBeenCalledWith("submitted-progress", "assigned-case");
    expect(mocks.getReview).not.toHaveBeenCalledWith("submitted-progress");
    mocks.identity.isImpersonating = false;
  });

  it("does not request submitted answers when the Case is outside Coach scope", async () => {
    mocks.getReview.mockClear();
    mocks.getCard.mockResolvedValueOnce(null);

    await expect(SubmittedHomeworkReviewRoute({ params: Promise.resolve({ caseId: "unassigned-case", progressId: "private-progress" }) })).rejects.toThrow("not found");

    expect(mocks.getReview).not.toHaveBeenCalled();
  });

  it("denies an impersonated Lead's unrelated or supervised Homework URL before private reads", async () => {
    mocks.workspace = "campus_lead";
    mocks.identity.roles = ["campus_lead"];
    mocks.identity.isImpersonating = true;
    mocks.getCard.mockClear(); mocks.getViewAsReview.mockClear();
    mocks.campusAccess.mockResolvedValueOnce({ kind: "supervisory", teamId: "coach-team" });
    await expect(SubmittedHomeworkReviewRoute({ params: Promise.resolve({ caseId: "supervised-case", progressId: "private-progress" }) })).rejects.toThrow("not found");
    expect(mocks.getCard).not.toHaveBeenCalled();
    expect(mocks.getViewAsReview).not.toHaveBeenCalled();
    mocks.workspace = "coach"; mocks.identity.roles = ["super_admin", "coach"]; mocks.identity.isImpersonating = false;
  });
});
