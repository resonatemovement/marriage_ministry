import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { formatDateInput, parseDateInput } from "./date-picker";

const source = readFileSync("components/ui/date-picker.tsx", "utf8");
const calendarSource = readFileSync("components/ui/calendar.tsx", "utf8");

describe("shared shadCN DatePicker", () => {
  it("renders selected dates in MM/DD/YYYY format", () => {
    expect(formatDateInput("2026-10-14")).toBe("10/14/2026");
  });

  it("keeps the public parser available for existing validated date payloads", () => {
    expect(parseDateInput("10/14/2026")).toEqual({ date: "2026-10-14", error: null });
  });

  it("returns an inline validation error for incomplete or invalid date text", () => {
    expect(parseDateInput("10/14/").error).toBe("Enter a date in MM/DD/YYYY format.");
    expect(parseDateInput("02/30/2026").error).toBe("Enter a valid calendar date.");
  });

  it("uses a read-only calendar field and keeps keyboard activation available", () => {
    expect(source).toContain('placeholder="MM/DD/YYYY"');
    expect(source).toContain("readOnly");
    expect(source).toContain('aria-haspopup="dialog"');
    expect(source).toContain('event.key === "Enter" || event.key === " "');
    expect(source).toContain("onClick={() => setOpen(true)}");
    expect(source).not.toContain("onChange={(event)");
    expect(source).not.toContain("onPaste=");
    expect(source).toContain("onSelect={selectDate}");
    expect(source).toContain("value={formatDateInput(value)}");
    expect(source).toContain('type="text"');
    expect(source).toContain('aria-label={`Open ${label} calendar`}');
  });

  it("controls the popover and closes immediately after valid selection", () => {
    expect(source).toContain("<Popover open={open} onOpenChange={setOpen}>");
    expect(source).toContain("onChange(nextValue)");
    expect(source).toContain("setOpen(false)");
    expect(source).toContain("<PopoverContent");
  });

  it("preserves calendar range limits and optional date clearing", () => {
    expect(source).toContain('parseDateOnly("1900-01-01")');
    expect(source).toContain('parseDateOnly("2100-12-31")');
    expect(source).toContain("endMonth={latestDate}");
    expect(source).toContain("minimumDate && date < minimumDate");
    expect(source).toContain('aria-label={`Open ${label} calendar`}');
    expect(source).toContain('>Clear date</button>');
  });

  it("uses the shared inline form error treatment for invalid and required dates", () => {
    expect(source).toContain('"Meeting date is required."');
    expect(source).toContain('role="alert" className="text-sm text-danger-strong"');
    expect(source).toContain("aria-describedby={error ? errorId : undefined}");
  });

  it("supports an optional calendar minimum date without changing unrelated date pickers", () => {
    expect(source).toContain("minDate?: string");
    expect(source).toContain("disabled={{ before: minimumDate ?? earliestDate, after: latestDate }}");
    expect(source).toContain("startMonth={minimumDate ?? earliestDate}");
    expect(source).toContain("defaultMonth={calendarMonth ?? earliestDate}");
    expect(source).toContain("required && touched && !value");
  });

  it("keeps future-date navigation at or after the supplied minimum month", () => {
    expect(source).toContain("startMonth={minimumDate ?? earliestDate}");
    expect(source).toContain("disabled={{ before: minimumDate ?? earliestDate, after: latestDate }}");
  });

  it("renders centered 40px navigation hit targets above the caption with disabled semantics", () => {
    expect(calendarSource).toContain('navLayout="around"');
    expect(calendarSource).toContain('month: "relative space-y-3"');
    expect(calendarSource).toContain('month_caption: "relative mx-10 flex h-9 items-center justify-center"');
    expect(calendarSource).toContain('button_previous: "absolute left-0 top-0 z-10 grid size-10 place-items-center');
    expect(calendarSource).toContain('button_next: "absolute right-0 top-0 z-10 grid size-10 place-items-center');
    expect(calendarSource).toContain("aria-disabled:cursor-not-allowed aria-disabled:opacity-40");
  });

  it("uses a subtle accessible focus border without a blue outline or ring", () => {
    expect(source).toContain("focus-visible:outline-none focus-visible:border-brand-secondary");
    expect(source).not.toContain("focus-visible:ring");
    expect(source).not.toContain("focus-visible:outline-2");
    expect(source).not.toContain("focus-visible:text-brand-primary");
  });
});
