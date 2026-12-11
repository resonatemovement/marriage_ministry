import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const contextSource = readFileSync(new URL("./read-context.ts", import.meta.url), "utf8");
const queriesSource = readFileSync(new URL("./queries.ts", import.meta.url), "utf8");
const assessmentSource = readFileSync(new URL("../assessments/couple-queries.ts", import.meta.url), "utf8");

describe("impersonated Couple read isolation contract", () => {
  it("derives the profile exclusively from the effective server identity", () => {
    expect(contextSource).toContain("request.effectiveIdentity.id !== profileId");
    expect(contextSource).toContain('request.effectiveIdentity.roles.includes("couple")');
    expect(contextSource).toContain('.eq("profile_id", profileId).is("ended_at", null)');
  });

  it("requires one active two-person Couple group and one case", () => {
    expect(contextSource).toContain('.eq("group_type", "couple").eq("active", true)');
    expect(contextSource).toContain("groups.length !== 1");
    expect(contextSource).toContain("count !== 2 || !cases || cases.length !== 1");
  });

  it("keeps impersonated reads on the authenticated Super Admin JWT", () => {
    expect(contextSource).toContain("await createServerSupabaseClient()");
    expect(contextSource).not.toContain("createServiceRoleSupabaseClient");
  });

  it("scopes Session, Homework, and Assessment reads to that case and selected participant", () => {
    expect(queriesSource).toContain('.eq("id", caseSessionId).eq("counseling_case_id", caseId)');
    expect(queriesSource).toContain('.eq("profile_id", authenticatedProfileId)');
    expect(assessmentSource).toContain('.eq("profile_id", profileId).eq("counseling_case_id", context.caseId)');
  });
});
