import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ detail: null as unknown, workspace: "counselor" as string }));

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => createElement("div", null, children) }));
vi.mock("@/features/counseling-sessions/workspace-queries", () => ({ getCurrentWorkspaceRelationshipDetail: vi.fn(async () => state.detail) }));
vi.mock("@/features/people/people-teams-realtime", () => ({ PeopleTeamsRealtime: () => null }));
vi.mock("@/lib/auth/session", () => ({ requireActiveWorkspace: async () => ({ identity: { id: "viewer", isImpersonating: false }, workspace: state.workspace }) }));

import WorkspaceRelationshipDetailRoute from "./page";

const detail = {
  kind: "group" as const, id: "lead-team", type: "campus_leads" as const, name: "Berry Alan & Iris West", campusId: "campus-1", campus: "Hayward", updatedAt: "2026-12-01T00:00:00Z",
  members: [
    { id: "berry", firstName: "Berry", lastName: "Alan", name: "Berry Alan", gender: null, email: "berry@example.test", phone: "5105550101", campusId: "campus-1", photoPath: "berry.avif", roles: ["campus_lead"], accountStatus: "Active" as const, accountAccessState: "active_account" as const, onboardingStatus: "Onboarding Complete", onboardingComplete: true, photoUrl: "https://photos.test/berry.avif" },
    { id: "iris", firstName: "Iris", lastName: "West", name: "Iris West", gender: null, email: "iris@example.test", phone: "5105550102", campusId: "campus-1", photoPath: null, roles: ["campus_lead"], accountStatus: "Active" as const, accountAccessState: "active_account" as const, onboardingStatus: "Onboarding Incomplete", onboardingComplete: false, photoUrl: null },
  ],
  counselingStatus: null, activeAssignmentCount: 0, assignmentSummary: "Read-only relationship profile", coachAssignment: null, counselorAssignment: null, campusLeadAssignment: null, supervisionSummary: "Read-only relationship profile",
  operationalStatuses: [], assignedCouples: [],
};

describe("workspace relationship profile detail route", () => {
  beforeEach(() => {
    state.workspace = "counselor";
    state.detail = detail;
  });

  it("renders the shared People Detail cards, ordering, authorized contacts, and status indicators", async () => {
    const page = await WorkspaceRelationshipDetailRoute({ params: Promise.resolve({ teamId: "lead-team" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Workspace");
    expect(html).toContain("Campus Leads");
    expect(html).toContain("Berry Alan &amp; Iris West");
    expect(html).toContain("Hayward");
    expect(html).toContain("Campus Lead Members");
    expect(html).toContain("size-40 rounded-full");
    expect(html).toContain("https://photos.test/berry.avif");
    expect(html).toContain("berry@example.test");
    expect(html).toContain("(510) 555-0101");
    expect(html).toContain("Account: Active");
    expect(html).toContain("Onboarding: Complete");
    expect(html).toContain("Onboarding: Incomplete");
    expect(html.indexOf("Berry Alan")).toBeLessThan(html.indexOf("Iris West"));
    expect(html).not.toContain(">Edit<");
    expect(html).not.toContain("Permanently Delete");
  });

  it("renders an authorized pending invitation as the ordered second member card", async () => {
    state.detail = { ...detail, members: [detail.members[0], {
      id: "pending-iris", invitationId: "pending-iris", firstName: "Iris", lastName: "West", name: "Iris West", gender: null,
      email: "iris@example.test", phone: null, campusId: "campus-1", roles: [], accountStatus: "Invitation Sent", accountAccessState: "pending_invitation",
      onboardingStatus: "Invitation Pending", onboardingComplete: false, photoUrl: null, lifecycleStatus: "Pending", deliveryStatus: "Sent", pending: true,
    }] };
    const page = await WorkspaceRelationshipDetailRoute({ params: Promise.resolve({ teamId: "lead-team" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Berry Alan");
    expect(html).toContain("Iris West");
    expect(html).toContain("iris@example.test");
    expect(html).toContain("Account: Invitation pending");
    expect(html).not.toContain("Resend Invite");
    expect(html).not.toContain("Edit Details");
  });

  it("denies unrelated teams and does not render for other workspaces", async () => {
    state.detail = null;
    await expect(WorkspaceRelationshipDetailRoute({ params: Promise.resolve({ teamId: "other-team" }) })).rejects.toThrow("NOT_FOUND");
    state.workspace = "campus_lead";
    await expect(WorkspaceRelationshipDetailRoute({ params: Promise.resolve({ teamId: "lead-team" }) })).rejects.toThrow("REDIRECT:/workspace");
  });
});
