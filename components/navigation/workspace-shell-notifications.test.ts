import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ campusIds: vi.fn(async () => ["campus-a", "campus-b"]), notifications: vi.fn(async () => []), page: vi.fn(async () => ({ items: [], nextCursor: null })), unread: vi.fn(async () => 0) }));

vi.mock("./app-sidebar", () => ({ AppSidebar: () => null }));
vi.mock("./mobile-app-header", () => ({ MobileAppHeader: () => null }));
vi.mock("@/components/auth/view-as-banner", () => ({ ViewAsBanner: () => null }));
vi.mock("@/features/campus-lead/oversight-queries", () => ({ getCampusLeadCampusIds: state.campusIds }));
vi.mock("@/features/notifications/in-app-queries", () => ({ getInAppNotifications: state.notifications, getInAppNotificationPage: state.page, getInAppNotificationUnreadCount: state.unread }));
vi.mock("@/features/notifications/in-app-notification-menu", () => ({ InAppNotificationProvider: ({ value, children }: { value: { readOnly?: boolean }; children?: React.ReactNode }) => createElement("div", { "data-notification-provider": "true", "data-read-only": String(Boolean(value.readOnly)) }, children) }));
vi.mock("@/features/notifications/in-app-notification-topics", () => ({
  inAppNotificationTopics: ({ roles, campusIds = [], profileId }: { roles: string[]; campusIds?: string[]; profileId?: string }) => [
    ...(roles.includes("admin") || roles.includes("super_admin") ? ["people:admin"] : roles.includes("campus_lead") ? campusIds.map((id) => `people:campus:${id}`) : []),
    ...(profileId ? [`people:notification:${profileId}`] : []),
  ],
}));
vi.mock("@/features/notifications/in-app-notification-realtime", () => ({
  InAppNotificationRealtime: ({ profileId, topics = [], homeworkChanges = true }: { profileId: string; topics?: string[]; homeworkChanges?: boolean }) =>
    createElement("span", { "data-notification-profile": profileId, "data-notification-topics": topics.join(","), "data-homework-changes": String(homeworkChanges) }),
}));

import { WorkspaceShell } from "./workspace-shell";

function identity(roles: string[], isImpersonating = false) {
  return {
    id: "profile-a", actorUserId: "profile-a", effectiveUserId: "profile-a", actorDisplayName: "User A", displayName: "User A",
    roles: roles as never[], workspaces: roles as never[], onboardingRequired: false, accountStage: "active" as const, isImpersonating,
  };
}

describe("workspace notification infrastructure wiring", () => {
  beforeEach(() => { vi.clearAllMocks(); state.campusIds.mockResolvedValue(["campus-a", "campus-b"]); state.page.mockResolvedValue({ items: [], nextCursor: null }); state.unread.mockResolvedValue(0); });

  it("mounts an organization-scoped invisible listener for Admin roles", async () => {
    const markup = renderToStaticMarkup(await WorkspaceShell({ workspace: "admin", activeHref: "/dashboard", identity: identity(["admin"]) as never, children: null }));
    expect(markup).toContain('data-notification-topics="people:admin,people:notification:profile-a"');
    expect(markup).toContain('data-homework-changes="true"');
    expect(state.campusIds).not.toHaveBeenCalled();
    expect(state.page).toHaveBeenCalledWith("profile-a", { limit: 50 });
    expect(state.unread).toHaveBeenCalledWith("profile-a");
  });

  it("mounts only assigned campus topics for a real Campus Lead", async () => {
    const markup = renderToStaticMarkup(await WorkspaceShell({ workspace: "campus_lead", activeHref: "/dashboard", identity: identity(["campus_lead"]) as never, children: null }));
    expect(markup).toContain('data-notification-topics="people:campus:campus-a,people:campus:campus-b,people:notification:profile-a"');
    expect(state.campusIds).toHaveBeenCalledOnce();
    expect(state.page).toHaveBeenCalledWith("profile-a", { limit: 50 });
  });

  it("does not subscribe or mutate a selected user's notification state in View As", async () => {
    const markup = renderToStaticMarkup(await WorkspaceShell({ workspace: "campus_lead", activeHref: "/dashboard", identity: identity(["campus_lead"], true) as never, children: null }));
    expect(markup).not.toContain("data-notification-topics");
    expect(state.campusIds).not.toHaveBeenCalled();
    expect(state.page).not.toHaveBeenCalled();
    expect(state.unread).not.toHaveBeenCalled();
  });

  it("mounts a recipient-only private listener for Coach and Counselor recipients", async () => {
    for (const role of ["coach", "counselor"]) {
      const markup = renderToStaticMarkup(await WorkspaceShell({ workspace: role as never, activeHref: "/workspace", identity: identity([role]) as never, children: null }));
      expect(markup).toContain('data-notification-topics="people:notification:profile-a"');
      expect(markup).toContain('data-notification-profile="profile-a"');
      expect(markup).toContain('data-homework-changes="true"');
      expect(state.page).toHaveBeenCalledWith("profile-a", { limit: 50 });
      expect(state.unread).toHaveBeenCalledWith("profile-a");
    }
  });

  it("keeps the selected Couple notification feed read-only in View As", async () => {
    const markup = renderToStaticMarkup(await WorkspaceShell({ workspace: "couple", activeHref: "/workspace", identity: identity(["couple"], true) as never, children: null }));
    expect(markup).toContain('data-read-only="true"');
    expect(state.page).toHaveBeenCalledWith("profile-a", { limit: 50 });
    expect(state.unread).toHaveBeenCalledWith("profile-a");
    expect(markup).not.toContain("data-notification-topics");
  });
});
