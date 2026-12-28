import { renderAdminIntakeSubmittedEmail, renderCoupleIntakeSubmittedEmail } from "@/features/notifications/templates";
import { renderOnboardingReminderEmail } from "@/features/notifications/onboarding-reminder-template";
import { renderHomeworkCompletionEmail } from "@/features/notifications/homework-completion-template";
import { renderMeetingCancellationEmail, renderMeetingEmail } from "@/features/notifications/meeting-template";
import { renderReminderEmail } from "@/features/notifications/reminder-rules";

const appUrl = "https://example.test";
const to = "preview@example.test";
const startsAt = "2027-04-15T17:00:00.000Z";
const endsAt = "2027-04-15T18:00:00.000Z";
const meetingBase = { id: "preview-meeting", firstName: "Taylor", to, startsAt, endsAt, appUrl, googleUrl: "https://calendar.google.com/calendar/render?action=TEMPLATE", notificationId: "preview-notification" };

function safePreviewHtml(html: string) {
  return html.replace(/\s(?:href|action|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, " data-preview-link=\"disabled\"");
}

export function getEmailPreviewCatalog() {
  const intake = { coupleName: "Taylor & Morgan", relationshipStatus: "Married", campusName: "North Campus", submittedDate: "Apr 15, 2027", requestedSupport: "Marriage support", reviewUrl: `${appUrl}/intake-requests/preview` };
  const session = { title: "Communication and Connection", sessionTitle: "Communication and Connection", startsAt, homeworkStatus: "in_progress" as const, hasHomework: true, appUrl, notificationId: "preview-notification" };
  const homework = { to: [to], from: "Resonate <preview@example.test>", replyTo: to, notificationId: "preview", deliveryId: "preview", attemptId: "preview", completionCycle: 1, coupleNames: [{ firstName: "Taylor", lastName: "Sample" }, { firstName: "Morgan", lastName: "Sample" }], sessionNumber: 2, sessionTitle: "Communication and Connection", caseId: "preview", isUpdate: false };
  const options = [
    ["admin-intake", "Admin intake request" , renderAdminIntakeSubmittedEmail(intake, to)],
    ["couple-intake", "Couple intake receipt", renderCoupleIntakeSubmittedEmail({ firstName: "Taylor" }, to)],
    ["onboarding", "Onboarding reminder", renderOnboardingReminderEmail(to, `${appUrl}/login`)],
    ["homework-ready", "Homework ready for review", renderHomeworkCompletionEmail(homework)],
    ["homework-update", "Homework update", renderHomeworkCompletionEmail({ ...homework, isUpdate: true })],
    ...(["initial", "authored", "followup"] as const).flatMap((type) => [false, true].map((rescheduled) => [`meeting-${type}-${rescheduled ? "updated" : "scheduled"}`, `${type} meeting · ${rescheduled ? "updated" : "scheduled"}`, renderMeetingEmail({ ...meetingBase, title: "Communication and Connection", type, rescheduled })] as const)),
    ["meeting-cancellation", "Meeting cancellation", renderMeetingCancellationEmail({ id: meetingBase.id, firstName: "Taylor", coupleNames: ["Taylor Sample", "Morgan Sample"], to, title: "Initial Meeting", startsAt, endsAt, appUrl, notificationId: meetingBase.notificationId, calendarSequence: 2 })],
    ["homework-reminder", "Homework reminder", renderReminderEmail({ ...session, kind: "homework.reminder.72h", firstName: "Taylor", to, startsAt })],
    ["meeting-reminder-incomplete", "Meeting reminder · homework incomplete", renderReminderEmail({ ...session, kind: "meeting.reminder.24h", firstName: "Taylor", to, startsAt })],
    ["meeting-reminder-complete", "Meeting reminder · homework complete", renderReminderEmail({ ...session, kind: "meeting.reminder.24h", firstName: "Taylor", to, startsAt, homeworkStatus: "submitted" })],
  ] as const;
  return options.map(([id, label, message]) => ({ id, label, subject: message.subject, html: safePreviewHtml(message.html) }));
}
