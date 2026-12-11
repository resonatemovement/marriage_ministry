import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const query = readFileSync("features/assessments/couple-queries.ts", "utf8");
const actions = readFileSync("features/assessments/couple-actions.ts", "utf8");
const route = readFileSync("app/workspace/assessments/[assignmentId]/page.tsx", "utf8");
const rls = readFileSync("supabase/migrations/20261029130000_assessments_database_foundation.sql", "utf8");

describe("Couple Assessment access contract", () => {
  it("scopes personal attempts and answers to the authenticated profile and loads only authorized partner scores", () => {
    expect(query).toContain('.eq("profile_id", profileId)');
    expect(query).toContain('.eq("counseling_case_id", caseId).eq("assessment_schedule_id", scheduleId)');
    expect(query).toContain('.neq("profile_id", profileId)');
    expect(query).not.toContain("partner_attempts");
    expect(query).not.toContain("partner_responses");
  });

  it("keeps routes Couple-role gated and writes only through the existing authorized RPCs", () => {
    expect(route).toContain('identity.roles.includes("couple")');
    expect(actions).toContain('"start_assessment_attempt"');
    expect(actions).toContain('"save_assessment_response"');
    expect(actions).toContain('"submit_assessment_attempt"');
    expect(actions).not.toContain("service_role");
    expect(actions).not.toContain("from(\"assessment_responses\").insert");
  });

  it("relies on existing database RLS for owner-only participant answers and submitted immutability", () => {
    expect(rls).toContain("create policy assessment_responses_owner_read");
    expect(rls).toContain("using (profile_id = auth.uid())");
    expect(rls).toContain("Submitted Assessment responses are read-only");
    expect(rls).toContain("on conflict (attempt_id, question_id) do update");
  });

  it("keeps approved read-only impersonation reads scoped to the effective participant's in-progress attempts", () => {
    expect(query).toContain('initialAttempt?.status === "in_progress" ? initialAttempt.id : null');
    expect(query).toContain('activeRetake?.id ?? null');
    expect(query).toContain('.from("assessment_responses").select("attempt_id,question_id,choice_id").in("attempt_id", attemptIds).eq("profile_id", profileId)');
    expect(actions).toContain("viewAsWriteBlockMessage");
  });

  it("does not expose partner answer or attempt history in the rendered assessment contract", () => {
    expect(route).toContain('identity.roles.includes("couple")');
    expect(actions).toContain("voluntary_retake");
    expect(query).toContain('.eq("profile_id", profileId).order("attempt_number"');
    expect(query).toContain('.select("category_id,score,rank,is_primary").eq("attempt_id", latestAttempt.id)');
    expect(query).not.toContain('assessment_responses").select("attempt_id,question_id,choice_id").eq("profile_id", partnerAssignment.profile_id)');
  });
});
