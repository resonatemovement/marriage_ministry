import { describe, expect, it } from "vitest";

import { isAuthorizedCronRequest } from "./cron-request-auth";

const request = (headers: HeadersInit = {}) => new Request("https://app.example.test/api/cron/meeting-reminders", { headers });
const secret = "Bearer test-cron-secret";
const projectUrl = "https://productionref1234567890.supabase.co";

describe("isAuthorizedCronRequest", () => {
  it("keeps existing secret-only cron callers working unless project-ref enforcement is enabled", () => {
    expect(isAuthorizedCronRequest(request({ authorization: secret }), { CRON_SECRET: "test-cron-secret" })).toBe(true);
  });

  it("requires a project-ref header when strict environment enforcement is enabled", () => {
    expect(isAuthorizedCronRequest(request({ authorization: secret }), {
      CRON_SECRET: "test-cron-secret",
      CRON_REQUIRE_PROJECT_REF: "true",
      NEXT_PUBLIC_SUPABASE_URL: projectUrl,
    })).toBe(false);
  });

  it("accepts the project ref matching the destination application's Supabase URL", () => {
    expect(isAuthorizedCronRequest(request({
      authorization: secret,
      "x-supabase-project-ref": "productionref1234567890",
    }), {
      CRON_SECRET: "test-cron-secret",
      CRON_REQUIRE_PROJECT_REF: "true",
      NEXT_PUBLIC_SUPABASE_URL: projectUrl,
    })).toBe(true);
  });

  it("rejects a cross-environment project ref and malformed destination URL", () => {
    const environment = {
      CRON_SECRET: "test-cron-secret",
      CRON_REQUIRE_PROJECT_REF: "true",
      NEXT_PUBLIC_SUPABASE_URL: projectUrl,
    };
    expect(isAuthorizedCronRequest(request({ authorization: secret, "x-supabase-project-ref": "lctkqjjkhpyootwvttvj" }), environment)).toBe(false);
    expect(isAuthorizedCronRequest(request({ authorization: secret, "x-supabase-project-ref": "productionref1234567890" }), {
      ...environment,
      NEXT_PUBLIC_SUPABASE_URL: "http://productionref1234567890.supabase.co",
    })).toBe(false);
  });

  it("rejects a wrong cron secret even when the project ref matches", () => {
    expect(isAuthorizedCronRequest(request({
      authorization: "Bearer wrong",
      "x-supabase-project-ref": "productionref1234567890",
    }), {
      CRON_SECRET: "test-cron-secret",
      CRON_REQUIRE_PROJECT_REF: "true",
      NEXT_PUBLIC_SUPABASE_URL: projectUrl,
    })).toBe(false);
  });
});
