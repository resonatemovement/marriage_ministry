import type { EmailMessage, NotificationTemplateKey } from "./types";
import { HOMEWORK_COMPLETION_LOGO_URL } from "./homework-completion-template";

type AdminIntakeTemplateVariables = {
  coupleName: string;
  relationshipStatus: string;
  campusName: string;
  submittedDate: string;
  requestedSupport: string;
  reviewUrl: string;
};

type CoupleIntakeTemplateVariables = { firstName: string };

const escapeHtml = (value: string) => value.replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

const bodyStyle = "margin:0;padding:0;background-color:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#292524";
const cardStyle = "width:100%;max-width:560px;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px";
const contentStyle = "padding:28px 24px 24px;font-family:Arial,Helvetica,sans-serif;color:#292524";
const headingStyle = "margin:0;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.3;font-weight:700";
const paragraphStyle = "margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e";

export function brandedResonateEmail(content: string) {
  return `<!doctype html><html><body style="${bodyStyle}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f7f5" style="width:100%;background-color:#f7f7f5"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="${cardStyle}"><tr><td style="${contentStyle}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0 0 22px"><img src="${HOMEWORK_COMPLETION_LOGO_URL}" width="48" height="51" alt="Resonate Marriage Ministry logo" style="display:block;width:48px;height:auto;max-width:100%;border:0;text-decoration:none" /></td></tr></table>${content}</td></tr></table></td></tr></table></body></html>`;
}

export function brandedResonateEmailButton(label: string, url: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr><td bgcolor="#70452c" style="border-radius:7px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 18px;border-radius:7px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`;
}

export function renderAdminIntakeSubmittedEmail(variables: AdminIntakeTemplateVariables, to: string): EmailMessage {
  const subject = `New Marriage Ministry Counseling Request — ${variables.coupleName}`;
  const text = `A new counseling request has been submitted.\n\nCouple: ${variables.coupleName}\nRelationship status: ${variables.relationshipStatus}\nCampus: ${variables.campusName}\nSubmitted: ${variables.submittedDate}\nRequested support: ${variables.requestedSupport}\n\nReview Intake Request: ${variables.reviewUrl}`;
  const htmlBody = brandedResonateEmail(`<h1 style="${headingStyle};color:#292524">A new counseling request has been submitted.</h1><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#292524"><tr><td style="padding:0 0 8px;word-break:break-word"><strong>Couple:</strong> ${escapeHtml(variables.coupleName)}</td></tr><tr><td style="padding:0 0 8px;word-break:break-word"><strong>Relationship status:</strong> ${escapeHtml(variables.relationshipStatus)}</td></tr><tr><td style="padding:0 0 8px;word-break:break-word"><strong>Campus:</strong> ${escapeHtml(variables.campusName)}</td></tr><tr><td style="padding:0 0 8px;word-break:break-word"><strong>Submitted:</strong> ${escapeHtml(variables.submittedDate)}</td></tr><tr><td style="padding:0;word-break:break-word"><strong>Requested support:</strong> ${escapeHtml(variables.requestedSupport)}</td></tr></table><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr><td bgcolor="#70452c" style="border-radius:7px"><a href="${escapeHtml(variables.reviewUrl)}" style="display:inline-block;padding:12px 18px;border-radius:7px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#ffffff;text-decoration:none">Review Intake Request</a></td></tr></table>`);
  return { to, subject, text, html: htmlBody };
}

export function renderCoupleIntakeSubmittedEmail(variables: CoupleIntakeTemplateVariables, to: string): EmailMessage {
  const subject = "We received your counseling request";
  const text = `Hi ${variables.firstName},\n\nThank you for reaching out to Resonate Marriage Ministry.\n\nYour counseling request has been received successfully. Our Marriage Ministry team will review the information you and your partner submitted and will contact you about the appropriate next steps.\n\nThere is nothing else you need to do at this time.\n\nResonate Marriage Ministry`;
  const htmlBody = brandedResonateEmail(`<p style="${paragraphStyle}">Hi ${escapeHtml(variables.firstName)},</p><p style="${paragraphStyle}">Thank you for reaching out to Resonate Marriage Ministry.</p><h1 style="${headingStyle};margin-top:18px;color:#70452c">Your counseling request has been received successfully.</h1><p style="${paragraphStyle}">Our Marriage Ministry team will review the information you and your partner submitted and will contact you about the appropriate next steps.</p><p style="${paragraphStyle}">There is nothing else you need to do at this time.</p><p style="margin:26px 0 0;border-top:1px solid #e7e5e4;padding-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">Resonate Marriage Ministry</p>`);
  return { to, subject, text, html: htmlBody };
}

export const notificationTemplateDefaults: Record<NotificationTemplateKey, { channel: "email" }> = {
  intake_submitted_admin_email: { channel: "email" },
  intake_submitted_couple_email: { channel: "email" },
};
