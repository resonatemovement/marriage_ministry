import { describe, expect, it } from "vitest";

import {
  formatIntakeNoteTimestamp,
  intakeNoteRoleLabel,
  noteAuthorInitials,
  noteSaveDisabled,
} from "./internal-notes-model";

describe("Intake Internal Notes presentation helpers", () => {
  it("disables empty, whitespace-only, unchanged, and overlong note submissions", () => {
    expect(noteSaveDisabled("")).toBe(true);
    expect(noteSaveDisabled("  \n  ")).toBe(true);
    expect(noteSaveDisabled(" same ", "same")).toBe(true);
    expect(noteSaveDisabled("x".repeat(10001))).toBe(true);
    expect(noteSaveDisabled("A useful internal update")).toBe(false);
    expect(noteSaveDisabled("updated", "original")).toBe(false);
  });

  it("uses initials when an author has no photo and labels each authorized staff role", () => {
    expect(noteAuthorInitials("  Alex Morgan  ")).toBe("AM");
    expect(noteAuthorInitials(" ")).toBe("?");
    expect(intakeNoteRoleLabel("super_admin")).toBe("Super Admin");
    expect(intakeNoteRoleLabel("admin")).toBe("Admin");
    expect(intakeNoteRoleLabel("campus_lead")).toBe("Campus Lead");
  });

  it("formats server timestamps and gives malformed values a safe fallback", () => {
    expect(formatIntakeNoteTimestamp("not-a-date")).toBe("Time unavailable");
    expect(formatIntakeNoteTimestamp("2026-12-23T12:00:00.000Z")).not.toBe("Time unavailable");
  });

  it("provides a deterministic UTC hydration format while retaining local-time formatting after hydration", () => {
    const timestamp = "2026-12-23T18:22:00.000Z";
    expect(formatIntakeNoteTimestamp(timestamp, "UTC")).toBe("Dec 23, 2026, 6:22 PM");
    expect(formatIntakeNoteTimestamp(timestamp)).toBe(new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)));
  });
});
