export type IntakeNoteRole = "super_admin" | "admin" | "campus_lead";

export type IntakeInternalNote = {
  id: string;
  body: string;
  authorProfileId: string;
  authorName: string;
  authorRole: IntakeNoteRole;
  authorPhotoUrl: string | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
};

export type IntakeInternalNoteCursor = { createdAt: string; noteId: string };
export type IntakeInternalNotePage = {
  notes: IntakeInternalNote[];
  noteCount: number;
  hasMore: boolean;
  cursor: IntakeInternalNoteCursor | null;
};

export function noteSaveDisabled(value: string, originalValue?: string) {
  const normalized = value.trim();
  return !normalized || normalized.length > 10000 || normalized === (originalValue ?? "").trim();
}

export function noteAuthorInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase() ?? "").join("") || "?";
}

export function intakeNoteRoleLabel(role: IntakeNoteRole) {
  return role === "super_admin" ? "Super Admin" : role === "admin" ? "Admin" : "Campus Lead";
}

export function formatIntakeNoteTimestamp(value: string, timeZone?: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Time unavailable"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone } : {}) }).format(date);
}
