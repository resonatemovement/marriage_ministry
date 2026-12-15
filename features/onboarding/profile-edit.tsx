"use client";

import { useState, useTransition } from "react";

import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { updateOwnProfile } from "./management";
import { uploadOwnProfilePhoto } from "./actions";
import { formatPhoneInput } from "./phone";
import { validateOnboarding } from "./validation";
import { ProfilePhotoField } from "./profile-photo-field";
import { useProfilePhotoObjectUrl } from "./profile-photo-preview";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { useUnsavedChanges } from "@/components/unsaved-changes-provider";

type ProfileEditProps = {
  profileId: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  campus: string;
  hasPhoto: boolean;
  photoUrl: string | null;
};

export function ProfileEdit({ profileId, firstName, lastName, phone, email, campus, hasPhoto, photoUrl }: ProfileEditProps) {
  const initialFields = { firstName, lastName, phone: formatPhoneInput(phone) };
  const [fields, setFields] = useState(initialFields);
  const [savedFields, setSavedFields] = useState(initialFields);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Partial<Record<"firstName" | "lastName" | "phone", string>>>({});
  const [photoMessage, setPhotoMessage] = useState("");
  const [photoSaveError, setPhotoSaveError] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, showPhotoFile] = useProfilePhotoObjectUrl();
  const [savedPhotoUrl, setSavedPhotoUrl] = useState(photoUrl);
  const [savedHasPhoto, setSavedHasPhoto] = useState(hasPhoto);
  const dirty = fields.firstName !== savedFields.firstName || fields.lastName !== savedFields.lastName || fields.phone !== savedFields.phone || selectedPhoto !== null;
  useUnsavedChanges(dirty, `profile-edit:${profileId}`);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const validationErrors = validateOnboarding({
      firstName: String(data.get("firstName") ?? ""),
      lastName: String(data.get("lastName") ?? ""),
      phone: String(data.get("phone") ?? ""),
    });
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    startTransition(async () => {
      try {
        const result = await updateOwnProfile(data);
        if ("error" in result) {
          showErrorToast("Unable to update profile. Please try again.");
          return;
        }
        setSavedFields(fields);
        if (selectedPhoto) {
          const photoData = new FormData();
          photoData.set("photo", selectedPhoto);
          const photoResult = await uploadOwnProfilePhoto(photoData);
          if (!photoResult.success) {
            setPhotoSaveError(photoResult.error);
            showErrorToast("Unable to update profile. Please try again.");
            return;
          }

          let nextPhotoUrl = savedPhotoUrl;
          try {
            const { data: signed } = await createBrowserSupabaseClient().storage.from("profile-photos").createSignedUrl(`profiles/${profileId}/avatar.avif`, 3600);
            if (signed?.signedUrl) {
              const cacheBustedUrl = new URL(signed.signedUrl);
              cacheBustedUrl.searchParams.set("v", crypto.randomUUID());
              nextPhotoUrl = cacheBustedUrl.toString();
            }
          } catch {
            // The upload has succeeded; keep the existing signed URL as a fallback.
          }
          setSavedPhotoUrl(nextPhotoUrl);
          setSavedHasPhoto(true);
          setSelectedPhoto(null);
          showPhotoFile(null);
          setPhotoSaveError("");
          setPhotoMessage("Profile photo saved.");
        }
        showSuccessToast("Profile updated successfully.");
      } catch {
        if (selectedPhoto) setPhotoSaveError("The profile could not be saved. Your selected photo preview is still available.");
        showErrorToast("Unable to update profile. Please try again.");
      }
    });
  }

  return <form noValidate className="grid gap-6 rounded-lg border border-border bg-surface p-6 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]" onSubmit={submit}>
    <div className="grid min-w-0 content-start gap-4 lg:grid-cols-2">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">First name<input name="firstName" value={fields.firstName} onChange={(event) => setFields((current) => ({ ...current, firstName: event.target.value }))} aria-invalid={Boolean(errors.firstName)} aria-describedby={errors.firstName ? "profile-first-name-error" : undefined} className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" />{errors.firstName ? <span id="profile-first-name-error" role="alert" className="text-sm font-normal text-danger-strong">{errors.firstName}</span> : null}</label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">Last name<input name="lastName" value={fields.lastName} onChange={(event) => setFields((current) => ({ ...current, lastName: event.target.value }))} aria-invalid={Boolean(errors.lastName)} aria-describedby={errors.lastName ? "profile-last-name-error" : undefined} className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" />{errors.lastName ? <span id="profile-last-name-error" role="alert" className="text-sm font-normal text-danger-strong">{errors.lastName}</span> : null}</label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">Phone<input name="phone" value={fields.phone} onChange={(event) => setFields((current) => ({ ...current, phone: formatPhoneInput(event.target.value) }))} inputMode="tel" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "profile-phone-error" : undefined} className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" />{errors.phone ? <span id="profile-phone-error" role="alert" className="text-sm font-normal text-danger-strong">{errors.phone}</span> : null}</label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">Email<input value={email} readOnly className="min-h-10 w-full min-w-0 cursor-not-allowed rounded-md border border-border bg-surface-muted px-3 text-text-muted" /></label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium lg:col-span-2">Campus<input value={campus} readOnly className="min-h-10 w-full min-w-0 cursor-not-allowed rounded-md border border-border bg-surface-muted px-3 text-text-muted" /></label>
    </div>
    <div className="min-w-0"><ProfilePhotoField profileId={profileId} hasPhoto={savedHasPhoto} photoUrl={savedPhotoUrl} onSaved={() => undefined} deferUpload disabled={pending} selectedPhoto={selectedPhoto} previewUrl={photoPreviewUrl} onSelectedPhotoChange={(file) => { setSelectedPhoto(file); showPhotoFile(file); setPhotoSaveError(""); setPhotoMessage(""); }} saveError={photoSaveError} />{photoMessage ? <p role="status" className="mt-2 text-sm text-text-muted">{photoMessage}</p> : null}</div>
    <div className="flex flex-wrap gap-2 lg:col-span-2"><button type="submit" disabled={pending} className="min-h-10 w-full rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:w-fit">{pending ? "Saving..." : "Save Changes"}</button><button type="button" disabled={pending || !dirty} onClick={() => { setFields(savedFields); setSelectedPhoto(null); showPhotoFile(null); setPhotoSaveError(""); setPhotoMessage(""); setErrors({}); }} className="min-h-10 rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary disabled:opacity-60">Cancel</button></div>
  </form>;
}
