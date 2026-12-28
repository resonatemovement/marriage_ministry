import type { EmailMessage } from "./types";
import { brandedResonateEmail, brandedResonateEmailButton } from "./templates";

export type ReminderKind = "homework.reminder.72h" | "meeting.reminder.24h";
export type HomeworkState = "not_started" | "in_progress" | "submitted" | "reviewed" | null;

export type ReminderTiming = {
  hoursBefore: number;
  effectiveAt: string;
};

export type ReminderConfiguration = {
  meetingEnabled: boolean;
  meetingHoursBefore: number;
  homeworkEnabled: boolean;
  homeworkHoursBefore: number;
  updatedAt: string;
};

export function configuredReminderRules(settings: ReminderConfiguration) {
  return [
    { kind: "homework.reminder.72h" as const, enabled: settings.homeworkEnabled, timing: { hoursBefore: settings.homeworkHoursBefore, effectiveAt: settings.updatedAt } },
    { kind: "meeting.reminder.24h" as const, enabled: settings.meetingEnabled, timing: { hoursBefore: settings.meetingHoursBefore, effectiveAt: settings.updatedAt } },
  ].filter((rule) => rule.enabled);
}

export type ReminderMeeting = {
  id: string;
  startsAt: string;
  updatedAt: string;
  completedAt: string | null;
  cancelledAt?: string | null;
  caseActive: boolean;
  sessionActive: boolean;
  hasHomework: boolean;
};

function defaultHours(kind: ReminderKind) {
  return kind === "homework.reminder.72h" ? 72 : 24;
}

function reminderDueAt(meeting: ReminderMeeting, kind: ReminderKind, timing?: ReminderTiming) {
  return Date.parse(meeting.startsAt) - (timing?.hoursBefore ?? defaultHours(kind)) * 60 * 60 * 1000;
}

export function reminderIsDue(meeting: ReminderMeeting, kind: ReminderKind, now: number, timing?: ReminderTiming) {
  const target = reminderDueAt(meeting, kind, timing);
  const settingsEffectiveAt = timing ? Date.parse(timing.effectiveAt) : Number.NEGATIVE_INFINITY;
  return meeting.caseActive && meeting.sessionActive && !meeting.completedAt && !meeting.cancelledAt && Number.isFinite(target)
    && (!timing || Number.isFinite(settingsEffectiveAt)) && now >= target && now < Date.parse(meeting.startsAt)
    && Date.parse(meeting.updatedAt) <= target && settingsEffectiveAt <= target;
}

export function shouldSendReminder(meeting: ReminderMeeting, kind: ReminderKind, homeworkStatus: HomeworkState, now: number, timing?: ReminderTiming) {
  if (!reminderIsDue(meeting, kind, now, timing)) return false;
  if (kind === "homework.reminder.72h") return meeting.hasHomework && homeworkStatus !== "submitted" && homeworkStatus !== "reviewed";
  return true;
}

export function reminderDeliveryKey(meetingId: string, startsAt: string, kind: ReminderKind, profileId: string) {
  return `${meetingId}:${kind}:${startsAt}:${profileId}`;
}

export function renderReminderEmail(input: {
  kind: ReminderKind;
  firstName: string;
  to: string;
  sessionTitle: string;
  startsAt: string;
  homeworkStatus: HomeworkState;
  hasHomework: boolean;
  appUrl: string;
  notificationId: string;
}): EmailMessage {
  const meetingTime = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short" }).format(new Date(input.startsAt));
  const homeworkIncomplete = input.hasHomework && input.homeworkStatus !== "submitted" && input.homeworkStatus !== "reviewed";
  const isHomeworkReminder = input.kind === "homework.reminder.72h";
  const cta = isHomeworkReminder ? "Continue Homework" : homeworkIncomplete ? "Complete Homework" : input.hasHomework ? "View Session" : "View Meeting Details";
  const target = isHomeworkReminder || (input.kind === "meeting.reminder.24h" && homeworkIncomplete) ? `${input.appUrl}/workspace/homework` : `${input.appUrl}/workspace`;
  const subject = isHomeworkReminder ? `Reminder: Homework for ${input.sessionTitle}` : `Meeting reminder: ${input.sessionTitle}`;
  const body = isHomeworkReminder
    ? `Your Homework for ${input.sessionTitle} remains available to continue. Your upcoming Meeting is ${meetingTime}.`
    : homeworkIncomplete
      ? `Your Meeting for ${input.sessionTitle} is coming up on ${meetingTime}. Your Homework is still available to complete.`
      : `Your Meeting for ${input.sessionTitle} is coming up on ${meetingTime}.`;
  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  return {
    to: input.to,
    subject,
    text: `Hi ${input.firstName},\n\n${body}\n\n${cta}: ${target}\n\nResonate Marriage Ministry`,
    html: brandedResonateEmail(`<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">Hi ${escape(input.firstName)},</p><p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#57534e">${escape(body)}</p>${brandedResonateEmailButton(cta, target)}<p style="margin:26px 0 0;border-top:1px solid #e7e5e4;padding-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#78716c">Resonate Marriage Ministry</p>`),
    tags: [{ name: "notification_id", value: input.notificationId }],
  };
}
