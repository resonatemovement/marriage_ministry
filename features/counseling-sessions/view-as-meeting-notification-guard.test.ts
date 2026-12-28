import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(),
  assertWritesAllowed: vi.fn(),
  dispatch: vi.fn(),
  resend: vi.fn(),
  revalidatePath: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ requireOneOfRoles: mocks.requireRoles }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: mocks.assertWritesAllowed }));
vi.mock("@/features/notifications/meeting-notifications", () => ({
  dispatchMeetingNotifications: mocks.dispatch,
  meetingNotificationEventMatchesState: (eventType: string, cancelledAt: string | null) => eventType === "meeting.cancelled" ? Boolean(cancelledAt) : !cancelledAt,
  resendMeetingNotification: mocks.resend,
}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ from: mocks.from })) }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { resendMeetingNotification } from "./actions";

function formData() {
  const data = new FormData();
  data.set("caseId", "case-1");
  data.set("meetingId", "meeting-1");
  data.set("deliveryId", "delivery-1");
  data.set("profileId", "profile-1");
  return data;
}

describe("View As guard for privileged meeting email resend", () => {
  beforeEach(() => {
    mocks.requireRoles.mockReset().mockResolvedValue({ id: "actor", roles: ["super_admin"] });
    mocks.assertWritesAllowed.mockReset().mockResolvedValue(undefined);
    mocks.dispatch.mockReset();
    mocks.resend.mockReset().mockResolvedValue({ success: true });
    mocks.revalidatePath.mockReset();
    mocks.from.mockImplementation((table: string) => {
      const row = table === "case_session_meetings"
        ? { id: "meeting-1", counseling_case_id: "case-1", completed_at: null }
        : { id: "delivery-1", recipient_profile_id: "profile-1", status: "failed", counseling_case_id: "case-1", meeting_id: "meeting-1" };
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: row, error: null }),
      };
      return query;
    });
  });

  it("checks trusted View As state before the service-role email resend", async () => {
    mocks.assertWritesAllowed.mockRejectedValue(new Error("Changes are disabled while viewing as another user."));

    await expect(resendMeetingNotification(formData())).resolves.toEqual({
      error: "Changes are disabled while viewing as another user.",
    });
    expect(mocks.assertWritesAllowed).toHaveBeenCalledOnce();
    expect(mocks.resend).not.toHaveBeenCalled();
  });

  it("preserves the normal authorized resend path when the database preflight allows writes", async () => {
    await expect(resendMeetingNotification(formData())).resolves.toEqual({ success: true });
    expect(mocks.resend).toHaveBeenCalledWith("meeting-1", "profile-1", "delivery-1");
  });
});
