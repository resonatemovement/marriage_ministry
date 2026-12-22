import type { EmailMessage } from "./types";
import { brandedResonateEmail, brandedResonateEmailButton } from "./templates";

export const ONBOARDING_REMINDER_LOGO_URL = "https://marriage-ministry-dev.vercel.app/images/logo-email.png";

function escapeHtml(value: string) {
  return value.replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]!);
}

export function renderOnboardingReminderEmail(to: string, loginUrl: string): EmailMessage {
  const safeUrl = escapeHtml(loginUrl);
  const text = `Your Resonate account setup is not complete.\n\nIf you have accepted your invitation, sign in to continue setup: ${loginUrl}\n\nIf you have not accepted your invitation or it has expired, contact your ministry administrator for a new invitation.\n\nResonate Marriage Ministry`;
  const html = brandedResonateEmail(`<h1 style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.3;font-weight:700;color:#292524">Your Resonate account setup is not complete.</h1><p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">If you have accepted your invitation, sign in to continue setup.</p>${brandedResonateEmailButton("Complete Your Profile", safeUrl)}<p style="margin:26px 0 0;border-top:1px solid #e7e5e4;padding-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">If you have not accepted your invitation or it has expired, contact your ministry administrator for a new invitation.</p><p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">Resonate Marriage Ministry</p>`);

  return {
    to,
    subject: "Continue setting up your Resonate account",
    text,
    html,
    tags: [{ name: "category", value: "onboarding_reminder" }],
  };
}
