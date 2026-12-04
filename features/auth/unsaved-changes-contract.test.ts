import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

describe("credential forms use shared unsaved-changes protection", () => {
  it("protects an entered reset email until the generic confirmation is shown", () => {
    const form = source("./forgot-password-form.tsx");
    expect(form).toContain('useUnsavedChanges(Boolean(email) && !submitted, "auth:forgot-password")');
    expect(form).toContain("setSubmitted(true)");
  });

  it("retains dirty state on password-update failure and clears it after Auth confirms success", () => {
    const createPassword = source("./create-password-form.tsx");
    const resetPassword = source("./password-reset-page.tsx");

    expect(createPassword).toContain('useUnsavedChanges(dirty, "auth:create-password")');
    expect(createPassword.indexOf("if (passwordUpdateError)")).toBeLessThan(createPassword.indexOf("setSavedCredentials({ password, confirmation })"));

    expect(resetPassword).toContain('useUnsavedChanges(validRecovery && !updated && dirty, "auth:password-reset")');
    expect(resetPassword).toContain('if (result.status === "failed")');
    expect(resetPassword).toContain('if (result.status === "updated-signout-failed") {\n      setSavedCredentials({ password, confirmation });');
    expect(resetPassword).toContain('setSavedCredentials({ password, confirmation });\n    router.replace("/login?passwordReset=success")');
  });
});
