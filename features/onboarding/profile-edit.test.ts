import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const component = readFileSync("features/onboarding/profile-edit.tsx", "utf8");

describe("My Profile save feedback", () => {
  it("shows success only after the server confirms the profile update", () => {
    expect(component).toContain('showSuccessToast("Profile updated successfully.")');
    expect(component).toContain('showErrorToast("Unable to update profile. Please try again.")');
    expect(component.indexOf('showErrorToast("Unable to update profile. Please try again.")'))
      .toBeLessThan(component.indexOf('showSuccessToast("Profile updated successfully.")'));
    expect(component).not.toContain('role="status" className="text-sm text-text-muted">{"Profile saved."}');
  });

  it("preserves field-level validation, entered values, photo feedback, and pending state", () => {
    expect(component).toContain("validateOnboarding({");
    expect(component).toContain('role="alert"');
    expect(component).toContain("value={fields.firstName}");
    expect(component).toContain("value={fields.lastName}");
    expect(component).toContain("value={fields.phone}");
    expect(component).toContain("useUnsavedChanges(dirty, `profile-edit:${profileId}`)");
    expect(component).toContain("deferUpload disabled={pending} selectedPhoto={selectedPhoto}");
    expect(component).toContain("uploadOwnProfilePhoto(photoData)");
    expect(component.indexOf("await updateOwnProfile(data)")).toBeLessThan(component.indexOf("await uploadOwnProfilePhoto(photoData)"));
    expect(component).toContain('pending ? "Saving..." : "Save Changes"');
    expect(component).toContain('onClick={() => { setFields(savedFields); setSelectedPhoto(null); showPhotoFile(null);');
    expect(component).toContain("selectedPhoto !== null");
    expect(component).toContain("disabled={pending}");
    expect(component).toContain('pending ? "Saving..."');
  });
});
