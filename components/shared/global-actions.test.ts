import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/notifications/in-app-notification-menu", () => ({ InAppNotificationMenu: () => createElement("button", { type: "button", "aria-label": "Notifications" }, "Notifications") }));

import { GlobalActions } from "./global-actions";

describe("GlobalActions", () => {
  it("removes the inert Search button and keeps the notification action in place", () => {
    const markup = renderToStaticMarkup(createElement(GlobalActions, { className: "hidden lg:flex" }));
    expect(markup).toContain('class="shrink-0 items-center gap-2 hidden lg:flex"');
    expect(markup).toContain('aria-label="Notifications"');
    expect(markup).not.toContain("Search");
  });
});
