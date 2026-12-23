import { createElement, type ComponentProps, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./internal-note-actions", () => ({
  createIntakeInternalNote: vi.fn(),
  deleteIntakeInternalNote: vi.fn(),
  loadMoreIntakeInternalNotes: vi.fn(),
  updateIntakeInternalNote: vi.fn(),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./status-manager", () => ({
  IntakeStatusManager: ({ isSuperAdmin, canCorrectStatus, status }: { isSuperAdmin: boolean; canCorrectStatus?: boolean; status?: string }) => createElement("section", null, "Manage Request", status === "under_review" ? "Current Status: Under Review" : "Current Status: Ready for Review", "Select an action", "Start Review", "Close Request", "Reopen for Review", canCorrectStatus && status === "under_review" ? "Return to Ready for Review" : null, isSuperAdmin ? "Delete" : null),
}));
vi.mock("@/features/people/resend-invitation-button", () => ({ ResendInvitationButton: ({ label }: { label: string }) => createElement("button", null, label) }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children?: ReactNode }) => createElement("div", { "data-sheet": "" }, children),
  SheetTrigger: ({ children }: { children?: ReactNode }) => createElement("div", { "data-sheet-trigger": "" }, children),
  SheetContent: ({ children, side }: { children?: ReactNode; side?: string }) => createElement("div", { role: "dialog", "data-side": side }, children),
  SheetDescription: ({ children }: { children?: ReactNode }) => createElement("p", null, children),
  SheetHeader: ({ children }: { children?: ReactNode }) => createElement("header", null, children),
  SheetTitle: ({ children }: { children?: ReactNode }) => createElement("h2", null, children),
  SheetClose: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
}));

import { IntakeRequestQueue, IntakeRequestReview } from "./intake-pages";
import type { IntakeRequestDetail } from "./types";

const request: IntakeRequestDetail = {
  id: "request-a", status: "ready_for_review", hasInvitedCouple: false, invitedGroupId: null, relationshipStatus: "engaged", campusName: "Campus A", campusId: "campus-a", requestedSupport: ["lay_counselor"], submittedAt: "2026-09-10T00:00:00.000Z",
  people: [
    { id: "person-a", personPosition: "requester", firstName: "Avery", lastName: "Rivera", email: "avery@example.com", phone: "4155550101", city: "Oakland", resonateConnections: ["member"] },
    { id: "person-b", personPosition: "partner", firstName: "Jordan", lastName: "Rivera", email: "jordan@example.com", phone: "4155550102", city: "Oakland", resonateConnections: ["mc"] },
  ],
  weddingDate: "2026-10-10", campusOther: null, currentlyWorkingWithCounselor: false, goals: "Grow together", questions: "What happens next?", referralSource: "friend", referralSourceOther: null,
  history: [{ id: 1, fromStatus: null, toStatus: "ready_for_review", changedAt: "2026-09-10T00:00:00.000Z", changedByName: null, note: null, reasonCode: null, reasonDetail: null }],
  deleteEligible: true,
};

function render(capabilities: Pick<ComponentProps<typeof IntakeRequestReview>, "canManageIntake" | "canDeleteIntake" | "canInvite" | "canCorrectStatus">, value = request) {
  return renderToStaticMarkup(createElement(IntakeRequestReview, { request: value, ...capabilities }));
}

describe("Intake request presentation capabilities", () => {
  it("renders URL-preserving Intake views as accessible segmented navigation", () => {
    const markup = renderToStaticMarkup(createElement(IntakeRequestQueue, {
      requests: [], search: "Rivera", status: "ready_for_review", view: "open", error: null,
    }));

    expect(markup).toContain('aria-label="Intake request views"');
    expect(markup).toContain('href="/intake-requests?q=Rivera&amp;status=ready_for_review&amp;view=open"');
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain("bg-surface-muted p-1");
    expect(markup).toContain("Open Requests");
    expect(markup).toContain("Added");
    expect(markup).toContain(">All</a>");
    expect(markup).toContain('name="q" value="Rivera"');
    expect(markup).toContain('aria-label="Clear search requests"');
    expect(markup).toContain("pl-10");
    expect(markup).toContain('type="button" aria-label="Clear search requests"');
    expect(markup).toContain('>Filter</button>');
  });

  it("hides the Intake clear button for an empty search without changing the selected view", () => {
    const markup = renderToStaticMarkup(createElement(IntakeRequestQueue, {
      requests: [], search: "", status: "ready_for_review", view: "open", error: null,
    }));
    expect(markup).not.toContain('aria-label="Clear search requests"');
    expect(markup).toContain('name="view" value="open"');
    expect(markup).toContain('name="status" value="ready_for_review"');
  });

  it("gives a Campus Lead normal workflow controls without permanent deletion", () => {
    const page = render({ canManageIntake: true, canDeleteIntake: false });

    expect(page).toContain("Couple Information");
    expect(page).toContain("Intake Details");
    expect(page).toContain("View Details");
    expect(page).toContain("Relationship Status");
    expect(page).toContain("Campus");
    expect(page).toContain("Connection to Resonate");
    expect(page).toContain("Counseling Needs");
    expect(page).toContain("Status History / Activity");
    expect(page).toContain("Start Review");
    expect(page).not.toContain("Invite Couple");
    expect(page).toContain("Close Request");
    expect(page).toContain("Reopen for Review");
    expect(page).not.toContain("Delete</section>");
  });

  it("preserves Admin workflow controls", () => {
    const page = render({ canManageIntake: true, canDeleteIntake: false });

    expect(page).toContain("Start Review");
    expect(page).not.toContain("Delete</section>");
  });

  it("renders the full original Intake information in the centered details modal for Admin and Campus Lead", () => {
    const detailedRequest: IntakeRequestDetail = {
      ...request,
      campusOther: "Community Campus",
      history: [...request.history, {
        id: 2,
        fromStatus: "under_review",
        toStatus: "referred_elsewhere",
        changedAt: "2026-09-11T00:00:00.000Z",
        changedByName: "Morgan Lead",
        note: "The request needs a different program.",
        reasonCode: "other",
        reasonDetail: "The request needs a different program.",
      }],
    };
    for (const page of [
      render({ canManageIntake: true, canDeleteIntake: false, canInvite: true, canCorrectStatus: true }, detailedRequest),
      render({ canManageIntake: true, canDeleteIntake: false, canInvite: true, canCorrectStatus: true }, detailedRequest),
      render({ canManageIntake: true, canDeleteIntake: true, canInvite: true, canCorrectStatus: true }, detailedRequest),
    ]) {
      expect(page).toContain('role="dialog" data-side="center"');
      expect(page).toContain("Wedding Date");
      expect(page).toContain("Other Campus");
      expect(page).toContain("Currently working with a Counselor/Therapist");
      expect(page).toContain("Requested Support");
      expect(page).toContain("Grow together");
      expect(page).toContain("What happens next?");
      expect(page).toContain("How did you find out about us?");
      expect(page).toContain("Status History / Activity");
      expect(page).toContain("Referral reason:");
      expect(page).toContain("Manage Request");
      expect(page).toContain("Emails &amp; Invitations");
    }
  });

  it("uses a centered responsive modal with a scrollable body and fixed header and footer", () => {
    const dialog = readFileSync("features/intake-requests/intake-details-dialog.tsx", "utf8");
    const sheet = readFileSync("components/ui/sheet.tsx", "utf8");

    expect(dialog).toContain("<SheetContent");
    expect(dialog).toContain('side="center"');
    expect(dialog).toContain("shrink-0 border-b");
    expect(dialog).toContain("min-h-0 flex-1 overflow-y-auto");
    expect(dialog).toContain("shrink-0 border-t");
    expect(dialog).toContain("<SheetClose asChild>");
    expect(sheet).toContain('"inset-x-4 top-1/2');
    expect(sheet).toContain("sm:left-1/2 sm:right-auto");
  });

  it("places shared Internal Notes directly after Intake Details and leaves the right rail intact", () => {
    const page = render({ canManageIntake: true, canDeleteIntake: false, canInvite: true, canCorrectStatus: true });
    expect(page.indexOf("Intake Details")).toBeLessThan(page.indexOf("Internal Notes"));
    expect(page.indexOf("Internal Notes")).toBeLessThan(page.indexOf("Manage Request"));
    expect(page).toContain("Emails &amp; Invitations");
    expect(page).toContain("Staff only");
  });

  it("keeps correction in the action menu for authorized roles and hides it for Campus Leads without scope", () => {
    const readyPage = render({ canManageIntake: true, canDeleteIntake: false, canCorrectStatus: true });
    expect(readyPage).toContain("Start Review");
    expect(readyPage).not.toContain("Return to Ready for Review");

    const reviewPage = render({ canManageIntake: true, canDeleteIntake: false, canCorrectStatus: true }, { ...request, status: "under_review" });
    expect(reviewPage).toContain("Return to Ready for Review");
    expect(reviewPage).toContain("Current Status:");

    const campusLeadPage = render({ canManageIntake: true, canDeleteIntake: false, canCorrectStatus: true }, { ...request, status: "under_review" });
    expect(campusLeadPage).toContain("Return to Ready for Review");
    const roleWithoutCorrection = render({ canManageIntake: true, canDeleteIntake: false, canCorrectStatus: false }, { ...request, status: "under_review" });
    expect(roleWithoutCorrection).not.toContain("Return to Ready for Review");
  });

  it("requires a confirmation and explains that correction history is recorded", () => {
    const source = readFileSync("features/intake-requests/status-manager.tsx", "utf8");
    expect(source).toContain("<AlertDialog open={confirmStatusCorrection}");
    expect(source).toContain("changes the status from Under Review to Ready for Review");
    expect(source).toContain("records the correction in status history");
    expect(source).toContain("router.refresh()");
  });

  it("shows permanent deletion only to an eligible Super Admin", () => {
    const page = render({ canManageIntake: true, canDeleteIntake: true });

    expect(page).toContain("Delete</section>");
  });

  it("keeps notification detail out of the sidebar and provides one management entry point", () => {
    const page = renderToStaticMarkup(createElement(IntakeRequestReview, {
      request,
      emailRecipients: [
        { key: "requester:avery@example.com", kind: "requester", staffProfileId: null, label: "Requester", email: "avery@example.com", eligible: true, attempts: [] },
        { key: "partner:jordan@example.com", kind: "partner", staffProfileId: null, label: "Partner", email: "jordan@example.com", eligible: true, attempts: [
          { id: "attempt-sent", attemptNumber: 1, status: "sent", errorCategory: null, createdAt: "2026-09-10T01:00:00.000Z" },
          { id: "attempt-failed", attemptNumber: 2, status: "failed", errorCategory: "provider_unavailable", createdAt: "2026-09-10T02:00:00.000Z" },
        ] },
      ],
    }));

    expect(page).toContain("Emails &amp; Invitations");
    expect(page).toContain("Couple Receipts");
    expect(page).toContain("Staff Notifications");
    expect(page).toContain("Couple Invitations");
    expect(page).toContain("Manage Emails &amp; Invitations");
    expect(page).not.toContain("Requester receipt email");
    expect(page).not.toContain("Resend</button>");
  });

  it("keeps Couple invitations in the shared panel and exposes the authorized tab", () => {
    const page = renderToStaticMarkup(createElement(IntakeRequestReview, {
      request: { ...request, status: "under_review" },
      canInvite: true,
    }));

    expect(page).toContain("Manage Emails &amp; Invitations");
    expect(page).not.toContain("Create Couple Invitations");
    expect(readFileSync("features/intake-requests/emails-invitations-panel.tsx", "utf8")).toContain('<TabsTrigger value="invitations"');
  });

  it("shows each partner's real invitation status and only offers resend for pending invitations", () => {
    const page = renderToStaticMarkup(createElement(IntakeRequestReview, {
      request: { ...request, status: "invited", hasInvitedCouple: true, invitedGroupId: "group-a" },
      canInvite: true,
      coupleInvitations: [
        { personId: "person-a", invitationId: "invite-a", status: "pending" },
        { personId: "person-b", invitationId: "invite-b", status: "accepted" },
      ],
    }));

    expect(page).toContain("Couple Invitations");
    // The Invitations tab is not initially active in this static render.
    expect(page).not.toContain("Resend Invitation");
    const panel = readFileSync("features/intake-requests/couple-account-invitations-section.tsx", "utf8");
    expect(panel).not.toContain("Create Couple Invitations");
    expect(panel).toContain("invitation?.status === \"pending\"");
    expect(panel).toContain("Resend Invitation");
  });

  it("keeps Couple invitation details hidden when the viewer lacks invitation capability", () => {
    const page = renderToStaticMarkup(createElement(IntakeRequestReview, {
      request: { ...request, status: "invited", hasInvitedCouple: true, invitedGroupId: "group-a" },
      canInvite: false,
    }));

    expect(page).toContain("Managed by Admin");
    expect(page).not.toContain("<TabsTrigger value=\"invitations\"");
  });
});
