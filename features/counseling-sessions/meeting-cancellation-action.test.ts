import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOneOfRoles: vi.fn(),
  viewAsWriteBlockMessage: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  dispatchMeetingCancellationNotifications: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
  order: [] as string[],
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireOneOfRoles: mocks.requireOneOfRoles }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: vi.fn(), viewAsWriteBlockMessage: mocks.viewAsWriteBlockMessage }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.createServerSupabaseClient }));
vi.mock("@/features/counseling-sessions/dev-reset", () => ({ isDevCounselingProject: vi.fn(() => false) }));
vi.mock("@/features/notifications/meeting-notifications", () => ({
  dispatchMeetingCancellationNotifications: mocks.dispatchMeetingCancellationNotifications,
  dispatchMeetingNotifications: vi.fn(),
  resendMeetingNotification: vi.fn(),
  meetingNotificationEventMatchesState: (eventType: string, cancelledAt: string | null) => eventType === "meeting.cancelled" ? Boolean(cancelledAt) : !cancelledAt,
}));

import { cancelScheduledMeeting } from "./actions";

function form() {
  const data = new FormData();
  data.set("caseId", "case-1");
  data.set("meetingId", "meeting-1");
  return data;
}

describe("cancelScheduledMeeting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.order.length = 0;
    mocks.viewAsWriteBlockMessage.mockResolvedValue(null);
    mocks.rpc.mockImplementation(async () => { mocks.order.push("cancel-rpc"); return { data: "meeting-1", error: null }; });
    mocks.createServerSupabaseClient.mockResolvedValue({ rpc: mocks.rpc });
    mocks.dispatchMeetingCancellationNotifications.mockImplementation(async () => { mocks.order.push("send-notices"); return { attempted: 2, sent: 2, failed: 0 }; });
  });

  it("dispatches only after the authorized cancellation RPC succeeds and revalidates the case", async () => {
    const result = await cancelScheduledMeeting(form());
    expect(mocks.requireOneOfRoles).toHaveBeenCalledWith(["campus_lead", "coach", "counselor", "super_admin"], "/workspace");
    expect(mocks.rpc).toHaveBeenCalledWith("cancel_case_session_meeting", { target_meeting_id: "meeting-1" });
    expect(mocks.order).toEqual(["cancel-rpc", "send-notices"]);
    expect(mocks.dispatchMeetingCancellationNotifications).toHaveBeenCalledWith("meeting-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workspace");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workspace/cases/case-1");
    expect(result).toMatchObject({ success: true, notifications: { attempted: 2, sent: 2, failed: 0 } });
  });

  it("does not send when cancellation fails or the RPC returns another meeting", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Meeting changed" } });
    expect(await cancelScheduledMeeting(form())).toEqual({ error: "Meeting changed" });
    expect(mocks.dispatchMeetingCancellationNotifications).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({ data: "other-meeting", error: null });
    expect(await cancelScheduledMeeting(form())).toEqual({ error: "Scheduled Meeting is unavailable." });
    expect(mocks.dispatchMeetingCancellationNotifications).not.toHaveBeenCalled();
  });

  it("reproduces the unbound Supabase RPC rest error and confirms the action preserves client binding", async () => {
    const invoke = vi.fn(async (name: string, args: { target_meeting_id: string }) => ({ data: name === "cancel_case_session_meeting" ? args.target_meeting_id : null, error: null }));
    const rpcMethod = function (this: { rest: { invoke: typeof invoke } }, name: string, args: { target_meeting_id: string }) {
      return this.rest.invoke(name, args);
    };
    const client = { rest: { invoke }, rpc: rpcMethod };
    const detachedRpc = client.rpc as unknown as (name: string, args: { target_meeting_id: string }) => Promise<unknown>;
    expect(() => detachedRpc("cancel_case_session_meeting", { target_meeting_id: "meeting-1" }))
      .toThrow("Cannot read properties of undefined (reading 'rest')");

    mocks.createServerSupabaseClient.mockResolvedValue(client);
    const result = await cancelScheduledMeeting(form());
    expect(result).toMatchObject({ success: true });
    expect(invoke).toHaveBeenCalledWith("cancel_case_session_meeting", { target_meeting_id: "meeting-1" });
    expect(mocks.dispatchMeetingCancellationNotifications).toHaveBeenCalledWith("meeting-1");
  });

  it("does not send if View As blocks the mutation", async () => {
    mocks.viewAsWriteBlockMessage.mockResolvedValue("Application changes are disabled while viewing as another user.");
    expect(await cancelScheduledMeeting(form())).toEqual({ error: "Application changes are disabled while viewing as another user." });
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.dispatchMeetingCancellationNotifications).not.toHaveBeenCalled();
  });

  it("keeps dismissal separate from confirmation so closing the dialog cannot invoke cancellation", () => {
    const source = readFileSync("features/counseling-sessions/session-lifecycle-controls.tsx", "utf8");
    expect(source).toContain('<AlertDialogCancel disabled={pending}>Keep Meeting</AlertDialogCancel>');
    expect(source).toContain('onClick={(event) => { event.preventDefault(); confirmCancellation(); }}');
    expect(source).toContain("const result = await cancelScheduledMeeting(formData)");
  });
});
