import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), context: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ rpc: mocks.rpc })),
}));
vi.mock("./view-as-context", () => ({ getTrustedViewAsContext: mocks.context }));

import { getViewAsCoupleWorkspaceSummary } from "./view-as-couple-workspace";

const coupleContext = {
  actorProfileId: "real-super-admin",
  subjectProfileId: "selected-couple-member",
  workspace: "couple",
  readOnly: true,
  expiresAt: "2026-12-06T21:00:00.000Z",
};

const summary = {
  caseId: "authorized-case",
  coupleName: "Jordan and Casey",
  partners: [
    { id: "selected-couple-member", firstName: "Jordan", lastName: "Lee" },
    { id: "partner", firstName: "Casey", lastName: "Lee" },
  ],
  status: "active",
  completed: false,
  totalSessions: 8,
  currentSession: {
    id: "session-template",
    caseSessionId: "active-case-session",
    number: 2,
    actualSequence: 1,
    title: "Session Two",
  },
  nextMeeting: { startsAt: "2026-12-10T18:00:00.000Z", location: "Online" },
  homeworkRequired: true,
  homework: { status: "in_progress" },
};

describe("View As Couple Workspace read foundation", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.context.mockReset();
  });

  it("does not query without a trusted Couple workspace context", async () => {
    mocks.context.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...coupleContext, workspace: "coach" });
    await expect(getViewAsCoupleWorkspaceSummary()).resolves.toBeNull();
    await expect(getViewAsCoupleWorkspaceSummary()).resolves.toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requests only the database-derived subject summary with no browser-selected identifiers", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({ data: summary, error: null });

    await expect(getViewAsCoupleWorkspaceSummary()).resolves.toEqual(summary);
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("get_view_as_couple_workspace_summary");
  });

  it("projects only Couple-visible overview fields and excludes unexpected private payload fields", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({
      data: {
        ...summary,
        internalEmail: "private@example.invalid",
        counselorMaterial: [{ title: "Never return" }],
        homeworkAnswers: [{ answer: "private response" }],
        partners: summary.partners.map((partner) => ({ ...partner, email: "private@example.invalid", phone: "555-0100" })),
      },
      error: null,
    });

    const result = await getViewAsCoupleWorkspaceSummary();
    expect(result).toEqual(summary);
    expect(JSON.stringify(result)).not.toContain("private@example.invalid");
    expect(JSON.stringify(result)).not.toContain("Never return");
    expect(JSON.stringify(result)).not.toContain("private response");
  });

  it("returns null when the database denies or cannot resolve an authorized Couple record", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(getViewAsCoupleWorkspaceSummary()).resolves.toBeNull();
  });

  it("fails closed on RPC errors and malformed/ambiguous response data", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "private database detail" } });
    await expect(getViewAsCoupleWorkspaceSummary()).rejects.toThrow("could not be loaded");

    mocks.rpc.mockResolvedValueOnce({ data: { ...summary, partners: summary.partners.slice(0, 1) }, error: null });
    await expect(getViewAsCoupleWorkspaceSummary()).rejects.toThrow("could not be verified");
  });

  it("does not return partial records with a partner-private answer or email field", async () => {
    mocks.context.mockResolvedValue(coupleContext);
    mocks.rpc.mockResolvedValue({
      data: {
        ...summary,
        homework: { status: "in_progress", answer: "partner private answer" },
        partners: [
          summary.partners[0],
          { id: "partner", firstName: "Casey", lastName: "Lee", email: "hidden@example.invalid" },
        ],
      },
      error: null,
    });

    const result = await getViewAsCoupleWorkspaceSummary();
    expect(result).toEqual(summary);
    expect(JSON.stringify(result)).not.toContain("partner private answer");
    expect(JSON.stringify(result)).not.toContain("hidden@example.invalid");
  });
});
