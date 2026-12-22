"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { editPendingInvitation } from "./edit-pending-invitation";
import { isInvitationEmail } from "./invitation-validation";
import { formatPhoneInput, isValidPhone, normalizePhone } from "@/features/onboarding/phone";

export function EditPendingInvitationButton({ invitationId, firstName, lastName, email, phone = "", gender = null, showGender = false }: { invitationId: string; firstName: string; lastName: string; email: string; phone?: string | null; gender?: "male" | "female" | null; showGender?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [address, setAddress] = useState(email);
  const [phoneValue, setPhoneValue] = useState(formatPhoneInput(phone ?? ""));
  const [genderValue, setGenderValue] = useState(gender ?? "");
  const normalizedEmail = address.trim().toLowerCase();
  const emailChanged = normalizedEmail !== email.trim().toLowerCase();
  const changed = first.trim() !== firstName || last.trim() !== lastName || emailChanged || normalizePhone(phoneValue) !== (phone ?? "") || genderValue !== (gender ?? "");
  const valid = first.trim().length > 0 && first.trim().length <= 80 && last.trim().length > 0 && last.trim().length <= 80 && normalizedEmail.length <= 254 && isInvitationEmail(normalizedEmail) && (!phoneValue || isValidPhone(phoneValue));
  const close = () => { if (pending) return; setOpen(false); setFirst(firstName); setLast(lastName); setAddress(email); setPhoneValue(formatPhoneInput(phone ?? "")); setGenderValue(gender ?? ""); };
  return <>
    <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-primary hover:underline">Edit Details</button>
    <Sheet open={open} onOpenChange={(next) => { if (next) setOpen(true); else close(); }}>
      <SheetContent side="right" className="overflow-y-auto p-0">
        <SheetHeader className="border-b border-border px-6 py-5"><SheetTitle>Edit pending invitation</SheetTitle><SheetDescription>Name changes keep the current invitation link. Changing the email sends a new invitation link to the corrected address.</SheetDescription></SheetHeader>
        <form className="grid gap-4 p-6" onSubmit={(event) => {
          event.preventDefault();
          if (!changed || !valid || pending) return;
          const data = new FormData();
          for (const [key, value] of Object.entries({ invitationId, expectedFirstName: firstName, expectedLastName: lastName, expectedEmail: email, expectedPhone: phone ?? "", expectedGender: gender ?? "", firstName: first.trim(), lastName: last.trim(), email: normalizedEmail, phone: normalizePhone(phoneValue), gender: genderValue })) data.set(key, value);
          startTransition(async () => {
            const result = await editPendingInvitation(data);
            if ("error" in result) { showErrorToast(result.error); return; }
            showSuccessToast(result.emailChanged ? result.delivery === "sent" ? "Invitation updated and sent." : "Invitation updated, but delivery failed. Use Resend Invite to retry." : "Invitation details updated.");
            setOpen(false);
            router.refresh();
          });
        }}>
          <label className="grid gap-1.5 text-sm font-medium">First name<Input autoComplete="given-name" value={first} maxLength={80} onChange={(event) => setFirst(event.target.value)} required /></label>
          <label className="grid gap-1.5 text-sm font-medium">Last name<Input autoComplete="family-name" value={last} maxLength={80} onChange={(event) => setLast(event.target.value)} required /></label>
          <label className="grid gap-1.5 text-sm font-medium">Email<Input type="email" autoComplete="email" value={address} maxLength={254} onChange={(event) => setAddress(event.target.value)} required /></label>
          <label className="grid gap-1.5 text-sm font-medium">Phone<Input type="tel" autoComplete="tel" value={phoneValue} onChange={(event) => setPhoneValue(formatPhoneInput(event.target.value))} /></label>
          {showGender ? <label className="grid gap-1.5 text-sm font-medium">Gender<Select value={genderValue} onValueChange={setGenderValue}><SelectTrigger><SelectValue placeholder="Choose gender" /></SelectTrigger><SelectContent><SelectItem value="male">Male</SelectItem><SelectItem value="female">Female</SelectItem></SelectContent></Select></label> : null}
          <div className="flex justify-end gap-3"><button type="button" onClick={close} disabled={pending} className="min-h-10 rounded-md px-3 text-sm font-semibold text-text-muted">Cancel</button><button type="submit" disabled={!changed || !valid || pending} className="min-h-10 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Saving..." : emailChanged ? "Update & Resend" : "Save Changes"}</button></div>
        </form>
      </SheetContent>
    </Sheet>
  </>;
}
