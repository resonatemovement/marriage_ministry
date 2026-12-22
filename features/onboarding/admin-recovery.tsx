"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { completeIncompleteProfile, getManualOnboardingReminderStatus, recoverIncompleteProfile, requestManualOnboardingReminder } from "./management";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { formatPhoneInput } from "./phone";
import { PhoneInput } from "./phone-input";
import { profilePhotoSourceError } from "./profile-photo-contract";
import { ProfilePhotoPreview, useProfilePhotoObjectUrl } from "./profile-photo-preview";
import { photoSelectionFeedback, photoUploadStarted, photoUploadSucceeded, PHOTO_UPLOAD_SUCCESS } from "./photo-feedback";
import { useFormUnsavedChanges, useUnsavedChanges } from "@/components/unsaved-changes-provider";
import { formatOnboardingReminderDateTime, onboardingReminderStateLabel } from "./reminder-presentation";

type Campus = { id: string; name: string; active: boolean };
type Props = { profileId: string; firstName: string; lastName: string; phone: string | null; campusId: string | null; email: string | null; missing: string[]; readinessVerified: boolean; stateEligible: boolean; completionEligible: boolean; campuses: Campus[] };

export function AdminOnboardingRecovery({ profileId, firstName, lastName, phone, campusId, email, missing, readinessVerified, stateEligible, completionEligible, campuses }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, showPhotoFile] = useProfilePhotoObjectUrl();
  const [photoFeedback, setPhotoFeedback] = useState(photoUploadStarted());
  const [pending, startTransition] = useTransition();
  const [reminderPending, setReminderPending] = useState(false);
  const [reminderMessage, setReminderMessage] = useState("");
  const [reminderStatus, setReminderStatus] = useState<{ state: string; lastSentAt: string | null; requestedAt: string } | null>(null);
  const [cooldownAvailable, setCooldownAvailable] = useState(true);
  const [phoneValue, setPhoneValue] = useState(formatPhoneInput(phone ?? ""));
  const photoInput = useRef<HTMLInputElement>(null);
  const recoveryFormRef = useRef<HTMLFormElement>(null);
  const { dirty, requestDiscard, markSaved } = useFormUnsavedChanges(recoveryFormRef, `admin-onboarding-recovery:${profileId}`, open);
  useUnsavedChanges(Boolean(open && selectedPhoto), `admin-onboarding-photo:${profileId}`);

  const requirementsComplete = readinessVerified && completionEligible;

  useEffect(() => { if (!requirementsComplete && stateEligible) void getManualOnboardingReminderStatus(profileId).then((result) => { if ("status" in result) { const status = result.status ?? null; setReminderStatus(status); setCooldownAvailable(!status || new Date(status.requestedAt).getTime() + 24 * 60 * 60 * 1000 <= Date.now()); } }); }, [profileId, requirementsComplete, stateEligible]);
  const cooldownAt = reminderStatus ? new Date(new Date(reminderStatus.requestedAt).getTime() + 24 * 60 * 60 * 1000) : null;
  function sendReminder() {
    if (reminderPending) return;
    setReminderPending(true); setReminderMessage("");
    void requestManualOnboardingReminder(profileId).then(async (result) => {
      if ("error" in result) { setReminderMessage(result.error); return; }
      setReminderMessage(result.outcome === "sent" ? "Reminder sent successfully." : result.outcome === "failed" ? "Reminder delivery failed. Check the delivery status before retrying." : "Reminder is pending delivery. Check the delivery status shortly.");
      const status = await getManualOnboardingReminderStatus(profileId);
      if ("status" in status) { const latest = status.status ?? null; setReminderStatus(latest); setCooldownAvailable(!latest || new Date(latest.requestedAt).getTime() + 24 * 60 * 60 * 1000 <= Date.now()); }
      router.refresh();
    }).finally(() => setReminderPending(false));
  }

  function selectPhoto(file: File | null) {
    setSelectedPhoto(file);
    showPhotoFile(file);
    setPhotoError(profilePhotoSourceError(file));
    setPhotoFeedback(photoSelectionFeedback(""));
    setError("");
  }

  return <section className="mt-5 min-w-0 rounded-md border border-warning-strong/25 bg-warning-soft p-4">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-sm font-semibold text-text-primary">{!readinessVerified ? "Unable to verify onboarding readiness" : requirementsComplete ? "Onboarding ready to complete" : "Onboarding incomplete"}</p>{!readinessVerified ? <p className="mt-1 text-sm text-text-muted">Refresh this page and try again. Completion is unavailable until requirements can be verified.</p> : requirementsComplete ? <p className="mt-1 text-sm text-text-muted">All required onboarding fields are present.</p> : <p className="mt-1 text-sm text-text-muted">Missing: {missing.join(", ")}</p>}<p className="mt-1 text-xs text-text-muted">Email is read-only: {email ?? "Not provided"}</p></div>
      {readinessVerified && !requirementsComplete && stateEligible ? <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { if (open) requestDiscard(() => { setOpen(false); setSelectedPhoto(null); showPhotoFile(null); }, dirty || Boolean(selectedPhoto)); else setOpen(true); }} className="min-h-9 rounded-md bg-brand-primary px-3 py-1.5 text-sm font-semibold text-white">{open ? "Close" : "Recover onboarding"}</button><AlertDialog><AlertDialogTrigger asChild><button type="button" disabled={reminderPending || !cooldownAvailable} className="min-h-9 rounded-md border border-brand-primary px-3 py-1.5 text-sm font-semibold text-brand-primary disabled:opacity-60">{reminderPending ? "Sending..." : "Send Reminder"}</button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Send onboarding reminder?</AlertDialogTitle><AlertDialogDescription>Send an onboarding reminder email to {firstName} {lastName} at {email ?? "no email address"} now?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-brand-primary hover:bg-brand-primary/90" onClick={sendReminder}>Send Reminder</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div> : null}
    </div>
    {open && !requirementsComplete ? <>
      <form ref={recoveryFormRef} className="mt-4 grid min-w-0 gap-3" onSubmit={(event) => { event.preventDefault(); setError(""); const data = new FormData(event.currentTarget); if (selectedPhoto) data.set("photo", selectedPhoto); startTransition(async () => { const result = await recoverIncompleteProfile(data); if ("error" in result) return setError(result.error); markSaved(); setSelectedPhoto(null); showPhotoFile(null); setPhotoFeedback(photoUploadSucceeded()); router.refresh(); }); }}>
        <input type="hidden" name="profileId" value={profileId} />
        <label className="grid min-w-0 gap-1 text-sm font-medium">First name<input name="firstName" defaultValue={firstName} required className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" /></label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">Last name<input name="lastName" defaultValue={lastName} required className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" /></label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">Phone<PhoneInput name="phone" value={phoneValue} onChange={setPhoneValue} required className="min-h-10 w-full min-w-0 rounded-md border border-border bg-white px-3" /></label>
        <div className="grid min-w-0 gap-1 text-sm font-medium"><span>Campus</span><Select name="campusId" defaultValue={campusId ?? undefined}><SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Select campus" /></SelectTrigger><SelectContent>{campuses.filter((campus) => campus.active).map((campus) => <SelectItem key={campus.id} value={campus.id}>{campus.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="grid min-w-0 gap-1 text-sm font-medium">
          <span>Profile photo</span>
          <ProfilePhotoPreview previewUrl={photoPreviewUrl} photoUrl={null} alt="Selected profile photo preview" className="size-24 rounded-full object-cover" />
          <input ref={photoInput} name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => selectPhoto(event.target.files?.[0] ?? null)} className="sr-only" disabled={pending} />
          {photoFeedback.success ? <p role="status" className="text-sm text-success-strong">{PHOTO_UPLOAD_SUCCESS}</p> : selectedPhoto ? <><p className="min-w-0 truncate text-sm text-text-muted" title={selectedPhoto.name}>{selectedPhoto.name}</p><label className="inline-flex min-h-9 w-fit cursor-pointer items-center rounded-md border border-brand-primary bg-white px-3 py-1.5 text-sm font-semibold text-brand-primary"><span>Change photo</span><input aria-label="Change photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => selectPhoto(event.target.files?.[0] ?? null)} className="sr-only" disabled={pending} /></label></> : <button type="button" onClick={() => photoInput.current?.click()} className="inline-flex min-h-10 w-fit items-center rounded-md bg-white px-3 text-sm font-semibold text-brand-primary ring-1 ring-border">Choose photo</button>}
          {photoError ? <p role="alert" className="text-sm text-danger-strong">{photoError}</p> : null}
        </div>
        <p className="text-xs text-text-muted">Roles, memberships, assignments, campus scope, and email cannot be changed here.</p>
        {error || photoFeedback.error ? <p role="alert" className="text-sm text-danger-strong">{error || photoFeedback.error}</p> : null}
        <button type="submit" disabled={pending} className="min-h-10 w-full rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving..." : "Save recovery fields"}</button>
      </form>
    </> : null}
    {requirementsComplete && stateEligible ? <button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await completeIncompleteProfile(profileId); setError("error" in result ? result.error : "Onboarding completed."); if (!("error" in result)) router.refresh(); })} className="mt-3 w-full rounded-md border border-brand-primary px-4 py-2 text-sm font-semibold text-brand-primary disabled:opacity-60 sm:w-auto">Complete onboarding</button> : null}
    {!requirementsComplete && stateEligible ? <div className="mt-2 text-xs text-text-muted">{reminderStatus ? <>Last sent: {reminderStatus.lastSentAt ? formatOnboardingReminderDateTime(reminderStatus.lastSentAt) : "Never"}. {onboardingReminderStateLabel(reminderStatus.state)}. {cooldownAvailable ? "Reminder available." : `Available after ${cooldownAt ? formatOnboardingReminderDateTime(cooldownAt.toISOString()) : ""}.`}</> : "Reminder status unavailable."}{reminderMessage ? <p role="status" className="mt-1">{reminderMessage}</p> : null}</div> : null}
    {error && !open ? <p role="alert" className="mt-3 text-sm text-danger-strong">{error}</p> : null}
  </section>;
}
