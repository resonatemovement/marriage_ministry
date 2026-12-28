export type TimeInputText = { value: string; digits: string; caret: number; hasExplicitColon: boolean; accepted: boolean };

function isHourPrefix(value: string) {
  if (value === "0") return true;
  if (!/^(?:0?[1-9]|1[0-2])$/.test(value)) return false;
  const hour = Number(value);
  return hour >= 1 && hour <= 12;
}

function isMinutePrefix(value: string) {
  if (!value) return true;
  if (value.length === 1) return /^[0-5]$/.test(value);
  return value.length === 2 && Number(value) <= 59;
}

function formatCandidate(rawValue: string) {
  const colonIndex = rawValue.indexOf(":");
  if (colonIndex !== -1) {
    if (rawValue.indexOf(":", colonIndex + 1) !== -1) return null;
    const hour = rawValue.slice(0, colonIndex);
    const minute = rawValue.slice(colonIndex + 1);
    if (hour === "0" || !isHourPrefix(hour) || !isMinutePrefix(minute)) return null;
    return { value: rawValue, digits: `${hour}${minute}`, colonAfterDigits: hour.length, hasExplicitColon: true, autoFormatted: false };
  }

  const digits = rawValue;
  if (!/^\d{0,4}$/.test(digits)) return null;
  if (digits.length <= 1) {
    return { value: digits, digits, colonAfterDigits: null, hasExplicitColon: false, autoFormatted: false };
  }

  if (digits.length === 2) {
    if (digits.startsWith("0")) {
      if (digits === "00") return null;
      return { value: digits, digits, colonAfterDigits: null, hasExplicitColon: false, autoFormatted: false };
    }
    const numericHour = Number(digits);
    if (numericHour <= 12) return { value: digits, digits, colonAfterDigits: null, hasExplicitColon: false, autoFormatted: false };
    const minuteTens = Number(digits[1]);
    if (minuteTens > 5) return null;
    return { value: `${digits[0]}:${digits[1]}`, digits, colonAfterDigits: 1, hasExplicitColon: false, autoFormatted: true };
  }

  if (digits.length === 3) {
    if (digits.startsWith("0")) {
      if (!isHourPrefix(digits.slice(0, 2)) || Number(digits[2]) > 5) return null;
      return { value: `${digits.slice(0, 2)}:${digits[2]}`, digits, colonAfterDigits: 2, hasExplicitColon: false, autoFormatted: true };
    }
    const hour = Number(digits[0]);
    const minute = Number(digits.slice(1));
    if (hour < 1 || hour > 9 || minute > 59) return null;
    return { value: `${digits[0]}:${digits.slice(1)}`, digits, colonAfterDigits: 1, hasExplicitColon: false, autoFormatted: true };
  }

  const hour = digits.slice(0, 2);
  const minute = digits.slice(2);
  if (!isHourPrefix(hour) || Number(minute) > 59) return null;
  return { value: `${hour}:${minute}`, digits, colonAfterDigits: 2, hasExplicitColon: false, autoFormatted: true };
}

export function sanitizeTimeInputText(rawValue: string, rawCaret: number, previousValue = "", inputType = "insertText"): TimeInputText {
  const isPaste = inputType === "insertFromPaste" || inputType === "insertFromDrop";
  const candidate = isPaste ? rawValue : rawValue.replace(/[^\d:]/g, "");
  const formatted = /^[\d:]*$/.test(candidate) ? formatCandidate(candidate) : null;
  const accepted = formatted !== null;
  const value = formatted?.value ?? previousValue;
  const digits = formatted?.digits ?? previousValue.replace(/\D/g, "");
  const colonAfterDigits = formatted?.colonAfterDigits ?? null;
  const rawPrefix = rawValue.slice(0, Math.max(0, rawCaret));
  const digitsBeforeCaret = (rawPrefix.match(/\d/g) ?? []).length;
  const colonBeforeCaret = rawPrefix.includes(":");
  const caret = accepted
    ? Math.min(value.length, digitsBeforeCaret + (colonAfterDigits !== null && (colonBeforeCaret || digitsBeforeCaret > colonAfterDigits) ? 1 : 0))
    : Math.min(rawCaret, previousValue.length);
  return { value, digits, caret, hasExplicitColon: formatted?.hasExplicitColon ?? previousValue.includes(":"), accepted };
}

export function isFormattedDigitContinuation(value: string, nextValue: string, inputType: string, selectionStart: number | null, selectionEnd: number | null) {
  const end = nextValue.length;
  return (inputType === "insertText" || inputType === "")
    && selectionStart === end
    && (selectionEnd ?? selectionStart) === end
    && nextValue.length === value.length + 1
    && nextValue.startsWith(value);
}
