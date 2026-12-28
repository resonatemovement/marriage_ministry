import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  send: vi.fn(),
  deliverRoutedEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: mocks.createClient }));
vi.mock("./provider", () => ({ createResendEmailProvider: () => ({ send: mocks.send }) }));
vi.mock("./email-routing-policy", () => ({ deliverRoutedEmail: mocks.deliverRoutedEmail }));

import { dispatchIntakeSubmittedNotifications } from "./intake-submitted";

const intake = {
  id: "request-id",
  campus_id: null,
  relationship_status: "married",
  requested_support: ["lay_counselor"],
  submitted_at: "2026-12-06T12:00:00.000Z",
  campus: null,
  campus_other: null,
  people: [
    { person_position: "requester", first_name: "Avery", last_name: "Example", email: "avery@example.test" },
    { person_position: "partner", first_name: "Blair", last_name: "Example", email: "blair@example.test" },
  ],
};

function makeServiceClient(
  options: {
    insertError?: { code: string; message: string } | null;
    profileQueryError?: { code: string; message: string } | null;
  } = {},
) {
  let nextDeliveryId = 0;
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const updateFilters: { column: string; value: string }[][] = [];
  const profileSelections: string[] = [];
  const client = {
    from(table: string) {
      if (table === "intake_requests") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: intake, error: null }) }) }) };
      if (table === "profile_roles") return { select: () => ({ in: async () => ({ data: [{ profile_id: "staff-profile", role: "admin" }], error: null }) }) };
      if (table === "profiles") return { select: (columns: string) => {
        profileSelections.push(columns);
        const relationshipError = options.profileQueryError ?? (columns.includes("campus_lead_assignments(")
          ? { code: "PGRST201", message: "Ambiguous relationship between profiles and campus_lead_assignments" }
          : null);
        return { in: () => ({ eq: async () => relationshipError
          ? { data: null, error: relationshipError }
          : { data: [{ id: "staff-profile", email: "staff@example.test", status: "active", campus_lead_assignments: [] }], error: null } }) };
      } };
      if (table === "notification_deliveries") return {
        insert(input: Record<string, unknown>) {
          inserts.push(input);
          return { select: () => ({ single: async () => options.insertError ? { data: null, error: options.insertError } : { data: { id: `delivery-${++nextDeliveryId}` }, error: null } }) };
        },
        update(input: Record<string, unknown>) {
          updates.push(input);
          const filters: { column: string; value: string }[] = [];
          updateFilters.push(filters);
          return { eq: (column: string, value: string) => { filters.push({ column, value }); return { eq: async (nextColumn: string, nextValue: string) => { filters.push({ column: nextColumn, value: nextValue }); return { error: null }; } }; } };
        },
      };
      throw new Error(`Unexpected table: ${table}`);
    },
  };
  return { client, inserts, updates, updateFilters, profileSelections };
}

describe("dispatchIntakeSubmittedNotifications", () => {
  const originalAppUrl = process.env.APP_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_URL = "https://dev.example.test";
    mocks.send.mockResolvedValue({ success: true, providerMessageId: "provider-message" });
    mocks.deliverRoutedEmail.mockImplementation(async (message, provider) => ({
      decision: { environment: "production", outcome: "production", intendedRecipients: [message.to], routedRecipients: [message.to], reason: null },
      result: await provider.send(message),
    }));
  });

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
    vi.restoreAllMocks();
  });

  it("records and attempts receipts for both partners and an eligible staff notification", async () => {
    const fake = makeServiceClient();
    mocks.createClient.mockReturnValue(fake.client);

    await dispatchIntakeSubmittedNotifications("request-id");

    expect(fake.inserts).toHaveLength(3);
    expect(fake.inserts.map((row) => row.template_key).sort()).toEqual([
      "intake_submitted_admin_email",
      "intake_submitted_couple_email",
      "intake_submitted_couple_email",
    ]);
    expect(mocks.send.mock.calls.map(([message]) => message.to).sort()).toEqual([
      "avery@example.test",
      "blair@example.test",
      "staff@example.test",
    ]);
    expect(fake.updates).toHaveLength(3);
    expect(fake.updateFilters.every((filters) => filters.some(({ column, value }) => column === "status" && value === "pending"))).toBe(true);
    expect(fake.updates.every((row) => row.status === "sent")).toBe(true);
    expect(fake.profileSelections).toContain("id,email,status,campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at)");
    expect(mocks.deliverRoutedEmail).toHaveBeenCalledTimes(3);
  });

  it("records provider rejections and logs only safe stage/category metadata", async () => {
    const fake = makeServiceClient();
    mocks.createClient.mockReturnValue(fake.client);
    mocks.send.mockResolvedValue({ success: false, errorCategory: "configuration", errorMessage: "Unverified private@example.test" });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await dispatchIntakeSubmittedNotifications("request-id");

    expect(fake.inserts).toHaveLength(3);
    expect(fake.updates).toHaveLength(3);
    expect(fake.updates.every((row) => row.status === "failed" && row.error_category === "configuration")).toBe(true);
    expect(log).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private@example.test");
  });

  it("records routing blocks independently and never calls the provider for the blocked recipient", async () => {
    const fake = makeServiceClient();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.createClient.mockReturnValue(fake.client);
    mocks.deliverRoutedEmail.mockImplementation(async (message, provider) => {
      if (message.to === "avery@example.test") return {
        decision: { environment: "unknown", outcome: "blocked", intendedRecipients: [message.to], routedRecipients: [], reason: "environment_identity_unverified" },
        result: { success: false, errorCategory: "routing_blocked", errorMessage: "Blocked by route policy.", deliveryCertainty: "rejected" },
      };
      return {
        decision: { environment: "production", outcome: "production", intendedRecipients: [message.to], routedRecipients: [message.to], reason: null },
        result: await provider.send(message),
      };
    });

    await dispatchIntakeSubmittedNotifications("request-id");

    expect(fake.inserts).toHaveLength(3);
    expect(fake.updates).toHaveLength(3);
    expect(fake.updates.filter((row) => row.error_category === "routing_blocked")).toHaveLength(1);
    expect(mocks.send.mock.calls.map(([message]) => message.to)).not.toContain("avery@example.test");
    expect(log.mock.calls.some(([message]) => message === "Intake notification delivery was blocked by routing policy.")).toBe(true);
  });

  it("logs database delivery-record failures without exposing raw error messages or recipients", async () => {
    const fake = makeServiceClient({ insertError: { code: "42501", message: "insert rejected for private@example.test" } });
    mocks.createClient.mockReturnValue(fake.client);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(dispatchIntakeSubmittedNotifications("request-id")).resolves.toBeUndefined();

    expect(fake.inserts).toHaveLength(3);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).toContain('"errorCode":"42501"');
    expect(JSON.stringify(log.mock.calls)).not.toContain("private@example.test");
    expect(JSON.stringify(log.mock.calls)).not.toContain("insert rejected");
  });

  it("reports pre-delivery lookup failures by safe stage and code", async () => {
    mocks.createClient.mockReturnValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "PGRST116", message: "private@example.test" } }) }), in: async () => ({ data: [], error: null }) }) }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await dispatchIntakeSubmittedNotifications("request-id");

    expect(mocks.send).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("Intake notification dispatch failed after intake submission.", {
      stage: "load_intake_and_staff_roles",
      errorCode: "PGRST116",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private@example.test");
  });

  it("reports staff-profile lookup failures by safe stage before delivery inserts", async () => {
    const fake = makeServiceClient({ profileQueryError: {
      code: "PGRST201",
      message: "Could not embed because more than one relationship was found for profiles and campus_lead_assignments",
    } });
    mocks.createClient.mockReturnValue(fake.client);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await dispatchIntakeSubmittedNotifications("request-id");

    expect(fake.profileSelections).toContain("id,email,status,campus_lead_assignments!campus_lead_assignments_profile_id_fkey(campus_id,ended_at)");
    expect(fake.inserts).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("Intake notification dispatch failed after intake submission.", {
      stage: "load_staff_profiles",
      errorCode: "PGRST201",
    });
  });
});
