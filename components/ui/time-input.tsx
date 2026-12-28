"use client";

import { useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isFormattedDigitContinuation, sanitizeTimeInputText } from "./time-input-model";
import { formatMeetingTimeInputOnBlur } from "@/lib/meeting-time-input";

export function TimeInput({ value, period, onChange, onPeriodChange, onBlur, error, label = "Meeting time (required)", name = "time" }: {
  value: string;
  period: "AM" | "PM" | "";
  onChange: (value: string) => void;
  onPeriodChange: (period: "AM" | "PM") => void;
  onBlur?: () => void;
  error?: string | null;
  label?: string;
  name?: string;
}) {
  const inputId = useId();
  const periodId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caretRevision, setCaretRevision] = useState(0);
  const lastFormattedInput = useRef<{ formatted: string; digits: string } | null>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input || pendingCaret.current === null) return;
    if (document.activeElement === input) input.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [value, caretRevision]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    let rawValue = input.value;
    let rawCaret = input.selectionStart ?? rawValue.length;
    const inputType = (event.nativeEvent as InputEvent).inputType ?? "";
    const previous = lastFormattedInput.current;
    if (previous?.formatted === value && isFormattedDigitContinuation(value, rawValue, inputType, input.selectionStart, input.selectionEnd)) {
      rawValue = `${previous.digits}${rawValue.slice(value.length)}`;
      rawCaret = rawValue.length;
    }

    const result = sanitizeTimeInputText(rawValue, rawCaret, value, inputType);
    if (result.accepted) {
      lastFormattedInput.current = !result.hasExplicitColon && result.value.includes(":")
        ? { formatted: result.value, digits: result.digits }
        : null;
    }
    pendingCaret.current = result.caret;
    setCaretRevision((revision) => revision + 1);
    onChange(result.value);
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const pastedText = event.clipboardData.getData("text");
    const selectionStart = input.selectionStart ?? value.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const rawValue = `${value.slice(0, selectionStart)}${pastedText}${value.slice(selectionEnd)}`;
    const result = sanitizeTimeInputText(rawValue, selectionStart + pastedText.length, value, "insertFromPaste");
    if (!result.accepted) event.preventDefault();
  };

  const handleBlur = () => {
    const normalized = formatMeetingTimeInputOnBlur(value);
    if (normalized !== value) onChange(normalized);
    lastFormattedInput.current = null;
    onBlur?.();
  };

  return <div className="grid gap-1.5 text-sm font-medium">
    <label htmlFor={inputId}>{label}</label>
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
      <Input
        id={inputId}
        ref={inputRef}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={5}
        autoComplete="off"
        placeholder="hh:mm"
        value={value}
        onPaste={handlePaste}
        onBlur={handleBlur}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={handleChange}
        className={`min-h-11 ${error ? "border-danger-strong" : ""}`}
      />
      <Select value={period || undefined} onValueChange={(value) => { if (value === "AM" || value === "PM") onPeriodChange(value); }}>
        <SelectTrigger id={periodId} aria-label="AM or PM" aria-required="true" aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="min-h-11">
          <SelectValue placeholder="AM/PM" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="AM">AM</SelectItem>
          <SelectItem value="PM">PM</SelectItem>
        </SelectContent>
      </Select>
    </div>
    {error ? <p id={errorId} role="alert" className="text-sm text-danger-strong">{error}</p> : null}
  </div>;
}
