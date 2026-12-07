import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  dispatch: vi.fn(),
  assertWritesAllowed: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnvironment: () => ({ url: "https://dev.example.test" }) }));
vi.mock("@/features/auth/view-as-context", () => ({ assertViewAsWritesAllowed: mocks.assertWritesAllowed }));
vi.mock("@/features/notifications/intake-submitted", () => ({ dispatchIntakeSubmittedNotifications: mocks.dispatch }));

import { submitPublicIntakeRequest } from "./submission-actions";
import { emptyDraft } from "./validation";

describe("public Intake submission email failure isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_SECRET_KEY = "test-only-secret";
    mocks.assertWritesAllowed.mockResolvedValue(undefined);
    mocks.dispatch.mockRejectedValue(new Error("Sensitive provider failure detail"));
  });

  afterEach(() => {
    delete process.env.SUPABASE_SECRET_KEY;
    vi.restoreAllMocks();
  });

  it("returns the persisted submission success even if the receipt dispatcher unexpectedly rejects", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "request-id", error: null });
    const client = {
      from: () => ({ select: () => ({ eq: async () => ({ data: [{ id: "campus-id" }], error: null }) }) }),
      rpc,
    };
    mocks.createClient.mockReturnValue(client);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const draft = emptyDraft();
    draft.you = { firstName: "Avery", lastName: "Example", gender: "male", phone: "4155550101", email: "avery@example.test", city: "Oakland", connections: ["member"] };
    draft.partner = { firstName: "Blair", lastName: "Example", gender: "female", phone: "4155550102", email: "blair@example.test", city: "Oakland", connections: ["mc"] };
    draft.relationshipStatus = "married";
    draft.campusId = "campus-id";
    draft.workingWithCounselor = "no";
    draft.requestedSupport = ["lay_counselor"];
    draft.goals = "Test goals";
    draft.questions = "Test questions";
    draft.referralSource = "website";

    await expect(submitPublicIntakeRequest(draft)).resolves.toEqual({ success: true });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).toHaveBeenCalledWith("request-id");
    expect(log).toHaveBeenCalledWith("Intake receipt dispatch unexpectedly rejected after the request was saved.");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Sensitive provider failure detail");
  });
});
