"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { showErrorToast, showSuccessToast } from "@/lib/toast";
import { resendPeopleInvitation } from "./invitation-actions";
export function ResendInvitationButton({ invitationId, label = "Resend Invite", className = "mt-3 text-center" }: { invitationId: string; label?: string; className?: string }) { const router = useRouter(); const [pending, startTransition] = useTransition(); return <div className={className}><button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await resendPeopleInvitation(invitationId); if ("error" in result) showErrorToast(result.error); else { showSuccessToast(`Invitation email resent to ${result.name}.`); router.refresh(); } })} className="text-sm font-semibold text-brand-primary hover:underline disabled:opacity-60">{pending ? "Resending..." : label}</button></div>; }
