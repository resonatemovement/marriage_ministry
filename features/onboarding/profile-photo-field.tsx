"use client";

import { ChangeEvent, useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";

import { uploadOwnProfilePhoto } from "./actions";
import { profilePhotoPath, profilePhotoSourceError } from "./profile-photo-contract";
import { ProfilePhotoPreview, useProfilePhotoObjectUrl } from "./profile-photo-preview";
import { useUnsavedChanges } from "@/components/unsaved-changes-provider";

type Props = {
  profileId: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  onSaved: (url: string) => void;
  deferUpload?: boolean;
  disabled?: boolean;
  selectedPhoto?: File | null;
  onSelectedPhotoChange?: (file: File | null) => void;
  previewUrl?: string | null;
  saveError?: string;
};

export function ProfilePhotoField({ profileId, hasPhoto, photoUrl, onSaved, deferUpload = false, disabled = false, selectedPhoto = null, onSelectedPhotoChange, previewUrl = null, saveError = "" }: Props) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [immediatePhoto, setImmediatePhoto] = useState<File | null>(null);
  const [immediatePreviewUrl, showImmediateFile] = useProfilePhotoObjectUrl();
  useUnsavedChanges(busy, `profile-photo-upload:${profileId}`);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const sourceError = profilePhotoSourceError(file);
    setError(sourceError);
    if (sourceError) {
      event.target.value = "";
      return;
    }

    if (deferUpload) {
      setError("");
      onSelectedPhotoChange?.(file);
      event.target.value = "";
      return;
    }

    setImmediatePhoto(file);
    showImmediateFile(file);
    setBusy(true);
    setError("");
    try {
      const data = new FormData();
      data.set("photo", file);
      const result = await uploadOwnProfilePhoto(data);
      if (!result.success) throw new Error(result.error);
      const { data: signed } = await createBrowserSupabaseClient().storage.from("profile-photos").createSignedUrl(profilePhotoPath(profileId), 3600);
      setImmediatePhoto(null);
      showImmediateFile(null);
      onSaved(signed?.signedUrl ?? "");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The image could not be uploaded."); }
    finally { setBusy(false); event.target.value = ""; }
  }

  const previewFile = deferUpload ? selectedPhoto : immediatePhoto;
  const activePreviewUrl = deferUpload ? previewUrl : immediatePreviewUrl;
  const description = deferUpload
    ? "Photo changes are saved when you click Save Changes."
    : hasPhoto ? "Photo saved. You can replace it before completing onboarding." : "A square profile photo is required.";

  return <section className="rounded-md border border-border bg-surface-muted p-4"><p className="text-sm font-semibold text-text-primary">Profile photo</p><ProfilePhotoPreview previewUrl={activePreviewUrl} photoUrl={photoUrl} alt={previewFile ? "Selected profile photo preview" : "Your saved profile"} className="mt-3 size-24 rounded-full object-cover" /><p className="mt-1 text-sm text-text-muted">{description}</p><div className="mt-3 flex flex-wrap gap-2"><label className="inline-flex h-10 cursor-pointer items-center rounded-md bg-white px-3 text-sm font-semibold text-brand-primary ring-1 ring-border"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={upload} className="sr-only" disabled={busy || disabled} />{busy ? "Preparing..." : hasPhoto || previewFile ? "Change photo" : "Upload photo"}</label></div>{error || saveError ? <p role="alert" className="mt-2 text-sm text-danger-strong">{error || saveError}</p> : null}</section>;
}
