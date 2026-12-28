export type UpcomingMeetingCandidate = {
  startsAt: string;
  completedAt: string | null;
  cancelledAt?: string | null;
};

/** Selects the nearest future meeting that is still scheduled and incomplete. */
export function nextUpcomingMeeting<T extends UpcomingMeetingCandidate>(
  meetings: readonly T[],
  now = Date.now(),
): T | null {
  return meetings
    .filter((meeting) => {
      const startsAt = Date.parse(meeting.startsAt);
      return meeting.completedAt === null
        && !meeting.cancelledAt
        && Number.isFinite(startsAt)
        && startsAt >= now;
    })
    .slice()
    .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt))[0] ?? null;
}
