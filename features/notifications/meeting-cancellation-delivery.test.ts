import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  route: vi.fn(),
  deliveryRows: [] as Array<{ delivery_key: string | null; id: string; recipient_profile_id: string }>,
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock("server-only", () => ({}));
vi.mock("resend", () => ({ Resend: class { suppressions = { get: async () => ({ data: null, error: { statusCode: 404 } }) }; } }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: () => ({ from: (table: string) => new Query(table) }) }));
vi.mock("./email-routing-policy", () => ({
  currentEmailEnvironmentIdentity: () => ({ nodeEnv: "development" }),
  routeEmailRecipients: (to: string) => mocks.route(to),
  deliverRoutedEmail: async (message: unknown, provider: { send: (message: unknown) => Promise<unknown> }) => ({ decision: { outcome: "allowlisted", reason: null }, result: await provider.send(message) }),
}));
vi.mock("./provider", () => ({ createResendEmailProvider: () => ({ send: mocks.send }) }));

class Query {
  private insertValues: Record<string, unknown> | null = null;
  constructor(private readonly table: string) {}
  select() { return this; }
  eq() { return this; }
  is() { return this; }
  order() { return this; }
  limit() { return this; }
  update(value: Record<string, unknown>) { mocks.updates.push(value); return this; }
  insert(value: Record<string, unknown>) { this.insertValues = value; mocks.inserts.push(value); return this; }
  async maybeSingle() {
    if (this.table === "case_session_meetings") return { data: { id: "meeting-1", counseling_case_id: "case-1", case_session_id: null, session_id: null, starts_at: "2026-12-30T18:00:00.000Z", ends_at: "2026-12-30T19:00:00.000Z", completed_at: null, cancelled_at: "2026-12-28T18:00:00.000Z", calendar_sequence: 8, session: null }, error: null };
    if (this.table === "counseling_cases") return { data: { couple_group_id: "couple-group" }, error: null };
    if (this.table === "notification_deliveries" && this.insertValues) {
      const value = this.insertValues;
      const key = typeof value.delivery_key === "string" ? value.delivery_key : null;
      const existing = key ? mocks.deliveryRows.find((row) => row.delivery_key === key) : null;
      if (existing) return { data: null, error: { code: "23505", message: "duplicate delivery" } };
      const id = `delivery-${mocks.deliveryRows.length + 1}`;
      mocks.deliveryRows.push({ delivery_key: key, id, recipient_profile_id: String(value.recipient_profile_id) });
      return { data: { id }, error: null };
    }
    return { data: null, error: null };
  }
  then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
    const value = this.table === "group_members"
      ? { data: [
          { member_position: 0, profile: { id: "partner-1", first_name: "Reed", last_name: "Richards", email: "reed@example.test" } },
          { member_position: 1, profile: { id: "partner-2", first_name: "Sue", last_name: "Storm", email: "sue@example.test" } },
        ], error: null }
      : { data: null, error: null };
    return Promise.resolve(value).then(resolve, reject);
  }
}

import { dispatchMeetingCancellationNotifications } from "./meeting-notifications";

describe("meeting cancellation delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deliveryRows.length = 0;
    mocks.inserts.length = 0;
    mocks.updates.length = 0;
    mocks.send.mockResolvedValue({ success: true, providerMessageId: "resend-message" });
    mocks.route.mockImplementation((to: string) => ({ environment: "local_dev", outcome: "allowlisted", intendedRecipients: [to], routedRecipients: [to], reason: null }));
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.APP_URL = "https://resonate.example";
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it("creates separate routed cancellation messages for both partners with the same original calendar identity", async () => {
    const result = await dispatchMeetingCancellationNotifications("meeting-1");
    expect(result).toEqual({ attempted: 2, sent: 2, failed: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(2);
    const messages = mocks.send.mock.calls.map(([message]) => message as { to: string; tags: Array<{ name: string; value: string }>; attachments: Array<{ content: string }> });
    expect(messages.map(({ to }) => to)).toEqual(["reed@example.test", "sue@example.test"]);
    expect(messages.map(({ tags }) => tags[0].name)).toEqual(["notification_id", "notification_id"]);
    expect(messages.map(({ attachments }) => attachments[0].content.match(/UID:([^\r\n]+)/)?.[1])).toEqual([
      "meeting-1@resonatemovement.org",
      "meeting-1@resonatemovement.org",
    ]);
    expect(messages.every(({ attachments }) => attachments[0].content.includes("SEQUENCE:8"))).toBe(true);
    expect(mocks.inserts.map(({ event_type, recipient_profile_id }) => [event_type, recipient_profile_id])).toEqual([
      ["meeting.cancelled", "partner-1"],
      ["meeting.cancelled", "partner-2"],
    ]);
  });

  it("uses the delivery key to prevent duplicate cancellation messages on retry", async () => {
    await dispatchMeetingCancellationNotifications("meeting-1");
    mocks.send.mockClear();
    const retry = await dispatchMeetingCancellationNotifications("meeting-1");
    expect(retry).toEqual({ attempted: 2, sent: 2, failed: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.inserts).toHaveLength(4);
  });

  it("keeps the other partner attempt independent when one provider send fails", async () => {
    mocks.send
      .mockResolvedValueOnce({ success: false, errorCategory: "provider", errorMessage: "temporary failure" })
      .mockResolvedValueOnce({ success: true, providerMessageId: "second-partner-message" });
    const result = await dispatchMeetingCancellationNotifications("meeting-1");
    expect(result).toEqual({ attempted: 2, sent: 1, failed: 1 });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("records blocked recipients without invoking the provider", async () => {
    mocks.route.mockImplementation((to: string) => ({ environment: "local_dev", outcome: "blocked", intendedRecipients: [to], routedRecipients: [], reason: "recipient_not_allowlisted_for_dev" }));
    const result = await dispatchMeetingCancellationNotifications("meeting-1");
    expect(result).toEqual({ attempted: 2, sent: 0, failed: 2 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.updates).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "failed", error_category: "routing_blocked" }),
    ]));
  });
});
