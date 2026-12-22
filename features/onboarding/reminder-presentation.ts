import { formatCounselingMeetingDateTime } from "@/features/counseling-sessions/meeting-date-time";

export function onboardingReminderStateLabel(state: string) {
  return state === "queued" ? "Reminder pending delivery" : state === "processing" ? "Reminder processing" : `Delivery status: ${state}`;
}

export function formatOnboardingReminderDateTime(value: string) {
  return formatCounselingMeetingDateTime(value);
}
