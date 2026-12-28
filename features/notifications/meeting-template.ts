import type { EmailMessage } from "./types";

import { meetingCancellationIcsContent, meetingIcsContent } from "./meeting-calendar";
import { brandedResonateEmail, brandedResonateEmailButton } from "./templates";
import { COUNSELING_TIME_ZONE, formatCounselingMeetingDateTime } from "@/features/counseling-sessions/meeting-date-time";

type MeetingEmailContext = {
  id: string;
  firstName: string;
  to: string;
  title: string;
  type: "initial" | "authored" | "followup";
  startsAt: string;
  endsAt: string;
  appUrl: string;
  googleUrl: string;
  rescheduled: boolean;
  notificationId: string;
  calendarSequence?: number;
};

type MeetingCancellationEmailContext = {
  id: string;
  firstName: string;
  coupleNames: string[];
  to: string;
  title: string;
  startsAt: string;
  endsAt: string;
  appUrl: string;
  notificationId: string;
  calendarSequence: number;
};

const html = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

export function renderMeetingEmail(context: MeetingEmailContext): EmailMessage {
  const meetingTitle = context.type === "initial" ? "Initial Meeting" : context.type === "followup" ? `${context.title} follow-up Meeting` : context.title;
  const cta = context.type === "initial" ? "View Meeting Details" : context.type === "followup" ? "View Current Session" : "View Session";
  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short" }).format(new Date(context.startsAt));
  const scheduleText = context.rescheduled ? `has been updated. Its new date and time are ${when}.` : `is scheduled for ${when}.`;
  const materialText = context.type === "authored" ? "Session Material and Homework are available in your workspace.\n\n" : "";
  const target = context.type === "initial" ? context.appUrl : `${context.appUrl}#current-session`;
  const event = { id: context.id, title: context.type === "initial" ? "Resonate Marriage Ministry — Initial Meeting" : `Resonate Marriage Ministry — ${context.title}`, startsAt: context.startsAt, endsAt: context.endsAt, appUrl: context.appUrl, calendarSequence: context.calendarSequence };
  const text = `Hi ${context.firstName},\n\nYour ${meetingTitle} ${scheduleText}\n\n${materialText}${cta}: ${target}\nAdd to Google Calendar: ${context.googleUrl}\n\nResonate Marriage Ministry`;
  const htmlBody = brandedResonateEmail(`<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">Hi ${html(context.firstName)},</p><p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">Your <strong>${html(meetingTitle)}</strong> ${html(scheduleText)}</p>${materialText ? `<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">${html(materialText.trim())}</p>` : ""}${brandedResonateEmailButton(cta, target)}<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e"><a href="${html(context.googleUrl)}">Add to Google Calendar</a></p><p style="margin:26px 0 0;border-top:1px solid #e7e5e4;padding-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">Resonate Marriage Ministry</p>`);
  return {
    to: context.to,
    subject: `${context.rescheduled ? "Updated meeting" : "Meeting scheduled"}: ${meetingTitle}`,
    text,
    html: htmlBody,
    tags: [{ name: "notification_id", value: context.notificationId }],
    attachments: [{ filename: "resonate-meeting.ics", content: meetingIcsContent(event), contentType: "text/calendar; charset=utf-8" }],
  };
}

export function renderMeetingCancellationEmail(context: MeetingCancellationEmailContext): EmailMessage {
  const meetingTitle = context.title;
  const coupleName = context.coupleNames.filter(Boolean).join(" & ") || "your Couple";
  const originalTime = `${formatCounselingMeetingDateTime(context.startsAt)} ${COUNSELING_TIME_ZONE}`;
  const event = {
    id: context.id,
    title: context.title,
    startsAt: context.startsAt,
    endsAt: context.endsAt,
    appUrl: context.appUrl,
    calendarSequence: context.calendarSequence,
  };
  const text = `Hi ${context.firstName},\n\nThe ${meetingTitle} for ${coupleName} has been cancelled.\n\nOriginal meeting date and time: ${originalTime}.\nThis is confirmation that the meeting was cancelled.\n\nView your Couple Workspace: ${context.appUrl}\n\nResonate Marriage Ministry`;
  const htmlBody = brandedResonateEmail(`<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">Hi ${html(context.firstName)},</p><p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">The <strong>${html(meetingTitle)}</strong> for <strong>${html(coupleName)}</strong> has been cancelled.</p><p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e"><strong>Original meeting date and time:</strong> ${html(originalTime)}.<br>This is confirmation that the meeting was cancelled.</p>${brandedResonateEmailButton("View your Couple Workspace", context.appUrl)}<p style="margin:26px 0 0;border-top:1px solid #e7e5e4;padding-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">Resonate Marriage Ministry</p>`);
  return {
    to: context.to,
    subject: `Meeting cancelled: ${meetingTitle}`,
    text,
    html: htmlBody,
    tags: [{ name: "notification_id", value: context.notificationId }],
    attachments: [{ filename: "resonate-meeting-cancellation.ics", content: meetingCancellationIcsContent(event), contentType: "text/calendar; charset=utf-8" }],
  };
}
