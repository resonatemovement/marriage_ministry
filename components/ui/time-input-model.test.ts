import { describe, expect, it } from "vitest";

import { isFormattedDigitContinuation, sanitizeTimeInputText } from "./time-input-model";

describe("time input editing", () => {
  it("formats numeric entry and removes unsupported typed input", () => {
    expect(sanitizeTimeInputText("630", 3)).toMatchObject({ value: "6:30", digits: "630" });
    expect(sanitizeTimeInputText("1230", 4)).toMatchObject({ value: "12:30", digits: "1230" });
    expect(sanitizeTimeInputText("letters 6@3#0", 12)).toMatchObject({ value: "6:30", digits: "630" });
    expect(sanitizeTimeInputText("12345", 5, "12:30")).toMatchObject({ value: "12:30", accepted: false });
  });

  it("rejects duplicate or incorrectly positioned colons and excess minute digits", () => {
    expect(sanitizeTimeInputText("12::3", 5, "12:30")).toMatchObject({ value: "12:30", accepted: false });
    expect(sanitizeTimeInputText("1:234", 5, "1:23")).toMatchObject({ value: "1:23", accepted: false });
    expect(sanitizeTimeInputText("123:4", 5, "6:30")).toMatchObject({ value: "6:30", accepted: false });
    expect(sanitizeTimeInputText(":6", 2, "")).toMatchObject({ value: "", accepted: false });
    expect(sanitizeTimeInputText("12:3:0", 6, "12:30")).toMatchObject({ value: "12:30", accepted: false });
  });

  it("preserves cursor positions during insertion, selection replacement, and deletion", () => {
    expect(sanitizeTimeInputText("12:30", 2).caret).toBe(2);
    expect(sanitizeTimeInputText("1:30", 2)).toMatchObject({ value: "1:30", caret: 2 });
    expect(sanitizeTimeInputText("1230", 2)).toMatchObject({ value: "12:30", caret: 2 });
    expect(sanitizeTimeInputText("1:3", 3)).toMatchObject({ value: "1:3", caret: 3 });
    expect(sanitizeTimeInputText("1:50", 3)).toMatchObject({ value: "1:50", caret: 3 });
    expect(sanitizeTimeInputText("1:0", 3)).toMatchObject({ value: "1:0", caret: 3 });
    expect(sanitizeTimeInputText("1:45", 2)).toMatchObject({ value: "1:45", caret: 2 });
  });

  it("continues a three-digit autoformat to the four-digit hour/minute interpretation", () => {
    expect(isFormattedDigitContinuation("1:23", "1:230", "insertText", 5, 5)).toBe(true);
    expect(isFormattedDigitContinuation("1:23", "1:230", "insertFromPaste", 5, 5)).toBe(false);
    expect(isFormattedDigitContinuation("1:23", "1:230", "insertText", 2, 2)).toBe(false);
  });

  it("rejects impossible completed hours and minutes without changing the previous value", () => {
    for (const invalid of ["56:66", "13:00", "6:60", "00:30", "0:30", "1260", "9999"]) {
      expect(sanitizeTimeInputText(invalid, invalid.length, "6:30", "insertFromPaste")).toMatchObject({ value: "6:30", accepted: false });
    }
  });

  it("accepts only prefixes that can still become a valid time", () => {
    for (const [candidate, expected] of [["0", "0"], ["06", "06"], ["63", "6:3"], ["063", "06:3"], ["12:5", "12:5"], ["1:0", "1:0"]]) {
      expect(sanitizeTimeInputText(candidate, candidate.length).value).toBe(expected);
    }
    for (const impossible of ["00", "56", "67", "6:6", "06:9"]) {
      expect(sanitizeTimeInputText(impossible, impossible.length, "5", "insertText")).toMatchObject({ value: "5", accepted: false });
    }
  });

  it("accepts valid formatted or numeric paste and rejects invalid paste atomically", () => {
    expect(sanitizeTimeInputText("630", 3, "", "insertFromPaste")).toMatchObject({ value: "6:30", accepted: true });
    expect(sanitizeTimeInputText("0630", 4, "", "insertFromPaste")).toMatchObject({ value: "06:30", accepted: true });
    expect(sanitizeTimeInputText("1230", 4, "", "insertFromPaste")).toMatchObject({ value: "12:30", accepted: true });
    expect(sanitizeTimeInputText("12:59", 5, "", "insertFromPaste")).toMatchObject({ value: "12:59", accepted: true });
    expect(sanitizeTimeInputText("letters 6:30", 12, "5:00", "insertFromPaste")).toMatchObject({ value: "5:00", accepted: false });
  });

  it("allows empty and incomplete editing values without inventing a time", () => {
    expect(sanitizeTimeInputText("", 0)).toMatchObject({ value: "", digits: "" });
    expect(sanitizeTimeInputText("6:", 2)).toMatchObject({ value: "6:", hasExplicitColon: true });
  });
});
