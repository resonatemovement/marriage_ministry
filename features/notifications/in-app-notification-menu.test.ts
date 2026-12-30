import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { InAppNotificationMenu, InAppNotificationProvider, inAppNotificationHref, relativeNotificationTime, type InAppNotification, type InAppNotificationMenuData } from "./in-app-notification-menu";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./in-app-actions", () => ({ loadMyInAppNotificationPage: vi.fn(), markAllInAppNotificationsRead: vi.fn(), markInAppNotificationRead: vi.fn() }));
vi.mock("@/components/ui/popover", () => {
  const Wrapper = ({ children }: { children?: React.ReactNode }) => createElement("div", null, children);
  const Trigger = ({ children }: { children?: React.ReactNode }) => createElement("button", null, children);
  return { Popover: Wrapper, PopoverContent: Wrapper, PopoverTrigger: Trigger };
});
vi.mock("@/components/unsaved-changes-provider", () => ({ useUnsavedChanges: () => ({ requestDiscard: (callback: () => void) => callback() }) }));

const intake: InAppNotification = {
  id: "notification-intake",
  notification_type: "new_intake_request",
  title: "New Intake Request",
  message: "A new request was submitted.",
  case_session_id: null,
  intake_request_id: "request-1",
  created_at: "2026-12-21T12:00:00.000Z",
  read_at: null,
  requester_name: "Avery Example",
  partner_name: "Blair Example",
  campus_name: "Hayward",
  submitted_at: "2026-12-21T12:00:00.000Z",
  destination_href: "/intake-requests/request-1",
};

function renderMenu(data: InAppNotificationMenuData) {
  return renderToStaticMarkup(createElement(InAppNotificationProvider, { value: data }, createElement(InAppNotificationMenu)));
}

describe("global in-app notification bell and menu", () => {
  it("shows the unread count and an Intake summary with secure destination data", () => {
    const markup = renderMenu({ notifications: [intake], unreadCount: 1 });
    expect(markup).toContain('aria-label="Notifications, 1 unread"');
    expect(markup).toContain(">1</span>");
    expect(markup).toContain("New Intake Request");
    expect(markup).toContain("Avery Example &amp; Blair Example · Hayward");
    expect(markup).toContain('dateTime="2026-12-21T12:00:00.000Z"');
    expect(markup).toContain("Mark All as Read");
    expect(markup).toContain("View History");
  });

  it("hides the unread indicator and shows the caught-up state at zero", () => {
    const markup = renderMenu({ notifications: [{ ...intake, read_at: "2026-12-21T13:00:00.000Z" }], unreadCount: 0 });
    expect(markup).toContain('aria-label="Notifications"');
    expect(markup).not.toContain('aria-hidden="true">0</span>');
    expect(markup).toContain("You&#x27;re all caught up");
  });

  it("retains Homework navigation and supports each notification destination", () => {
    const homework: InAppNotification = { ...intake, id: "notification-homework", notification_type: "homework_reopened", title: "Homework Reopened", case_session_id: "case-session-1", intake_request_id: null, destination_href: null, requester_name: null, partner_name: null, campus_name: null };
    const completed: InAppNotification = { ...homework, id: "notification-homework-completed", notification_type: "homework_completed", title: "Homework Completed", message: "Alex Example & Taylor Example have completed their Homework for Session 2.", destination_href: "/workspace/cases/case-1?tab=homework" };
    expect(inAppNotificationHref(homework)).toBe("/workspace/sessions/case-session-1?tab=homework");
    expect(inAppNotificationHref(completed)).toBe("/workspace/cases/case-1?tab=homework");
    expect(inAppNotificationHref(intake)).toBe("/intake-requests/request-1");
    const markup = renderMenu({ notifications: [completed], unreadCount: 1 });
    expect(markup).toContain("Homework Completed");
    expect(markup).toContain("Alex Example &amp; Taylor Example have completed their Homework for Session 2.");
  });

  it("formats submission timestamps as relative times", () => {
    expect(relativeNotificationTime("2026-12-21T11:00:00.000Z", Date.parse("2026-12-21T12:00:00.000Z"))).toBe("1 hour ago");
  });

  it("renders a recoverable read-model error without dropping the count", () => {
    const markup = renderMenu({ notifications: [], unreadCount: 2, error: "Notifications could not be loaded. Refresh the page and try again." });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Notifications could not be loaded.");
    expect(markup).toContain('aria-label="Notifications, 2 unread"');
  });

  it("keeps View As notification rows read-only", () => {
    const markup = renderMenu({ notifications: [intake], unreadCount: 1, readOnly: true });
    expect(markup).toContain('disabled=""');
    expect(markup).not.toContain('aria-label="Mark New Intake Request as read"');
  });
});
