import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function functionBody(text: string, name: string, nextName?: string) {
  const start = text.indexOf(`export async function ${name}`);
  const end = nextName ? text.indexOf(`export async function ${nextName}`, start) : text.length;
  expect(start, `${name} exists`).toBeGreaterThanOrEqual(0);
  return text.slice(start, end < 0 ? text.length : end);
}

describe("Stage 3A.2 privileged write preflight coverage (source contract)", () => {
  it("guards Auth administration and email delivery before the external operation", () => {
    const delivery = source("../people/invitation-delivery.ts");
    for (const [name, operation] of [
      ["createAuthIdentityAndSendActivation", "admin.createUser"],
      ["sendActivationForExistingAuthIdentity", "resetPasswordForEmail"],
      ["deleteAuthIdentity", "admin.deleteUser"],
    ]) {
      const body = functionBody(delivery, name);
      expect(body.indexOf("assertViewAsWritesAllowed")).toBeGreaterThanOrEqual(0);
      expect(body.indexOf("assertViewAsWritesAllowed")).toBeLessThan(body.indexOf(operation));
    }

    const reset = source("../auth/password-reset-actions.ts");
    expect(reset.indexOf("viewAsWriteBlockMessage")).toBeLessThan(reset.indexOf("requestPasswordReset("));
  });

  it("guards privileged team/intake deletions, invitations, and intake submission before service work", () => {
    const people = source("../people/invitation-actions.ts");
    for (const [name, nextName, operation] of [
      ["resendPeopleInvitation", "resendAccountSetup", "deleteAuthIdentity("],
      ["resendAccountSetup", "createPeopleInvitations", "sendActivationForExistingAuthIdentity("],
      ["createPeopleInvitations", undefined, "create_invitations"],
    ] as const) {
      const body = functionBody(people, name, nextName);
      expect(body.indexOf("viewAsWriteBlockMessage")).toBeGreaterThanOrEqual(0);
      expect(body.indexOf("viewAsWriteBlockMessage")).toBeLessThan(body.indexOf(operation));
    }

    const lifecycle = source("../people/person-lifecycle-actions.ts");
    for (const name of ["permanentlyDeletePerson", "permanentlyDeleteTeam"]) {
      const body = functionBody(lifecycle, name);
      expect(body.indexOf("viewAsWriteBlockMessage")).toBeGreaterThanOrEqual(0);
      expect(body.indexOf("viewAsWriteBlockMessage")).toBeLessThan(body.indexOf("adminClient()"));
    }

    const intakeDelete = source("../../features/intake-requests/delete-actions.ts");
    expect(intakeDelete.indexOf("viewAsWriteBlockMessage")).toBeLessThan(intakeDelete.indexOf("adminClient()"));
    const publicSubmission = source("../../features/intake-request-form/submission-actions.ts");
    expect(publicSubmission.indexOf("assertViewAsWritesAllowed")).toBeLessThan(publicSubmission.indexOf("createIntakeSubmissionClient()"));
  });

  it("guards profile and document Storage writes and signed-upload issuance", () => {
    const onboarding = source("../onboarding/management.ts");
    for (const name of ["recoverIncompleteProfile", "updateOwnProfile", "completeIncompleteProfile", "uploadAdminProfilePhoto"]) {
      expect(functionBody(onboarding, name)).toContain("viewAsWriteBlockMessage");
    }
    const ownProfile = source("../onboarding/actions.ts");
    for (const name of ["saveOnboardingProfile", "recordOnboardingPhoto", "uploadOwnProfilePhoto", "completeOnboarding"]) {
      expect(functionBody(ownProfile, name)).toContain("viewAsWriteBlockMessage");
    }
    const handoff = source("../onboarding/handoff-actions.ts");
    expect(functionBody(handoff, "createPhotoHandoff")).toContain("viewAsWriteBlockMessage");
    expect(functionBody(handoff, "uploadPhonePhoto")).toContain("assertViewAsWritesAllowed");

    const prepareEnrich = source("../prepare-enrich/server.ts");
    for (const [name, operation] of [
      ["preparePrepareEnrichUpload", "createSignedUploadUrl"],
      ["finalizePrepareEnrichUpload", ".upsert("],
    ]) {
      const body = functionBody(prepareEnrich, name);
      expect(body.indexOf("assertViewAsWritesAllowed")).toBeGreaterThanOrEqual(0);
      expect(body.indexOf("assertViewAsWritesAllowed")).toBeLessThan(body.indexOf(operation));
    }

    const resources = source("../resource-library/server.ts");
    for (const name of ["prepareUpload", "finalizeUpload", "cancelUpload", "editResourceMetadata", "archiveResource", "permanentlyDeleteResource", "retryResourceCleanup"]) {
      expect(functionBody(resources, name)).toContain("assertViewAsWritesAllowed");
    }
  });

  it("preflights Couple Homework and Assessment mutation actions before their persistence RPCs", () => {
    const homework = source("../couple-workspace/homework-participant-actions.ts");
    expect(homework.indexOf("viewAsWriteBlockMessage")).toBeGreaterThanOrEqual(0);
    expect(homework.indexOf("viewAsWriteBlockMessage")).toBeLessThan(homework.indexOf("createServerSupabaseClient()"));

    const assessments = source("../assessments/couple-actions.ts");
    for (const operation of ["start_assessment_attempt", "save_assessment_response", "submit_assessment_attempt"]) {
      const operationIndex = assessments.indexOf(operation);
      expect(operationIndex).toBeGreaterThanOrEqual(0);
      expect(assessments.lastIndexOf("viewAsWriteBlockMessage", operationIndex)).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps scheduled automation and provider webhooks separate from actor-initiated protection", () => {
    for (const path of [
      "../../app/api/cron/meeting-reminders/route.ts",
      "../../app/api/cron/homework-completion-notifications/route.ts",
      "../../app/api/cron/onboarding-reminders/route.ts",
      "../../app/api/webhooks/resend/route.ts",
    ]) {
      expect(source(path)).not.toContain("assertViewAsWritesAllowed");
      expect(source(path)).not.toContain("viewAsWriteBlockMessage");
    }

    const inventory = source("../../docs/VIEW_AS_STAGE_3A_MUTATION_INVENTORY.md");
    expect(inventory).toContain("does not install table-wide DML/TRUNCATE triggers");
    expect(inventory).toContain("Actorless cron, signature-verified provider webhooks");
  });
});
