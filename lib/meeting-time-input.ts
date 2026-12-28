export const MEETING_TIME_INPUT_PATTERN = /^(0?[1-9]|1[0-2]):[0-5][0-9]$/;

const hourOnlyPattern = /^(0?[1-9]|1[0-2])$/;

export function formatMeetingTimeInputOnBlur(value: string) {
  if (hourOnlyPattern.test(value)) return `${Number(value)}:00`;
  const digits = /^\d{3,4}$/.exec(value)?.[0];
  if (!digits) return value;
  const hour = digits.length === 3 ? digits.slice(0, 1) : digits.slice(0, 2);
  const minute = digits.length === 3 ? digits.slice(1) : digits.slice(2);
  return `${Number(hour)}:${minute}`;
}
