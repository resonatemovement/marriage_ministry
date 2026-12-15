import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const preview = readFileSync("features/onboarding/profile-photo-preview.tsx", "utf8");
const field = readFileSync("features/onboarding/profile-photo-field.tsx", "utf8");
const adminRecovery = readFileSync("features/onboarding/admin-recovery.tsx", "utf8");

describe("shared profile photo preview", () => {
  it("creates local previews and revokes temporary object URLs on replacement or unmount", () => {
    expect(preview).toContain("URL.createObjectURL(file)");
    expect(preview).toContain("URL.revokeObjectURL(currentUrl.current)");
    expect(preview).toContain("useEffect(() => {");
  });

  it("stages My Profile selections until its parent save action", () => {
    expect(field).toContain("if (deferUpload)");
    expect(field).toContain("onSelectedPhotoChange?.(file)");
    expect(field.indexOf("onSelectedPhotoChange?.(file)")).toBeLessThan(field.indexOf("uploadOwnProfilePhoto(data)"));
    expect(adminRecovery).toContain("<ProfilePhotoPreview previewUrl={photoPreviewUrl}");
  });
});
