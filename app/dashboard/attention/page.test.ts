import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  attention: { items: [] as Array<{ id: string; category: "Intake Request"; title: string; detail: string; href: string }> | null, error: null as "unauthorized" | "unavailable" | null },
}));
const requireOneOfWorkspaces = vi.hoisted(() => vi.fn(async () => ({ id: "profile", displayName: "Staff", roles: state.roles, workspaces: state.roles.includes("campus_lead") ? ["campus_lead"] : ["admin"], onboardingRequired: false, accountStage: "active" as const })));

vi.mock("@/lib/auth/session", () => ({ requireOneOfWorkspaces }));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: ({ workspace, children }: { workspace: string; children: ReactNode }) => createElement("div", { "data-workspace": workspace }, children) }));
vi.mock("@/features/dashboard/queries", () => ({ getDashboardAttentionItems: async () => state.attention }));
vi.mock("@/features/notifications/homework-completion-admin", () => ({ getHomeworkCompletionNotificationAlerts: async () => ({ alerts: [], error: false }), homeworkNotificationStatusMessage: () => "" }));
vi.mock("@/features/notifications/homework-completion-recovery-button", () => ({ HomeworkCompletionRecoveryButton: () => null }));

import DashboardAttentionRoute from "./page";

describe("Needs Attention route states", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.roles = ["admin"];
    state.attention = { items: [], error: null };
  });

  it("shows the same successful empty message for Super Admin, Admin, and Campus Lead", async () => {
    for (const roles of [["super_admin"], ["admin"], ["campus_lead"]]) {
      state.roles = roles;
      state.attention = { items: [], error: null };
      const markup = renderToStaticMarkup(await DashboardAttentionRoute());
      expect(markup).toContain("You&#x27;re all caught up!");
      expect(markup).toContain("There are no items requiring your attention at this time.");
      expect(markup).toContain("text-success-strong");
    }
  });

  it("shows populated items instead of the empty or error state", async () => {
    for (const roles of [["super_admin"], ["admin"], ["campus_lead"]]) {
      state.roles = roles;
      state.attention = { items: [{ id: "request", category: "Intake Request", title: "New Intake Request", detail: "North Campus", href: "/intake-requests/request" }], error: null };
      const markup = renderToStaticMarkup(await DashboardAttentionRoute());
      expect(markup).toContain("New Intake Request");
      expect(markup).not.toContain("You&#x27;re all caught up!");
      expect(markup).not.toContain("temporarily unavailable");
    }
  });

  it("retains a distinct genuine query error state", async () => {
    for (const roles of [["super_admin"], ["admin"], ["campus_lead"]]) {
      state.roles = roles;
      state.attention = { items: null, error: "unavailable" };
      const markup = renderToStaticMarkup(await DashboardAttentionRoute());
      expect(markup).toContain("Needs Attention is temporarily unavailable.");
      expect(markup).not.toContain("You&#x27;re all caught up!");
    }
  });
});
