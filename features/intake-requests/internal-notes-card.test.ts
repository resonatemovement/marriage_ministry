import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("./internal-note-actions", () => ({
  createIntakeInternalNote: vi.fn(),
  deleteIntakeInternalNote: vi.fn(),
  loadMoreIntakeInternalNotes: vi.fn(),
  updateIntakeInternalNote: vi.fn(),
}));

import { InternalNotesCard } from "./internal-notes-card";
import type { IntakeInternalNotePage } from "./internal-notes-model";

const basePage: IntakeInternalNotePage = {
  noteCount: 11,
  hasMore: true,
  cursor: { createdAt: "2026-12-22T10:00:00.000Z", noteId: "note-10" },
  notes: [{
    id: "note-1",
    body: "First line\nSecond line\nThird line\nFourth line\nFifth line",
    authorProfileId: "author-1",
    authorName: "Taylor Morgan",
    authorRole: "campus_lead",
    authorPhotoUrl: null,
    createdAt: "2026-12-22T10:00:00.000Z",
    updatedAt: "2026-12-22T11:00:00.000Z",
    editedAt: "2026-12-22T11:00:00.000Z",
    canEdit: true,
    canDelete: true,
  }],
};

describe("InternalNotesCard", () => {
  it("shows staff-only note metadata, authorship, edit marker, preview and stable Load more affordance", () => {
    const markup = renderToStaticMarkup(createElement(InternalNotesCard, { requestId: "request-1", initialPage: basePage }));
    expect(markup).toContain("Internal Notes");
    expect(markup).toContain("11 notes");
    expect(markup).toContain("Staff only");
    expect(markup).toContain("Add Note");
    expect(markup).toContain("Taylor Morgan");
    expect(markup).toContain("Campus Lead");
    expect(markup).toContain("Edited");
    expect(markup).toContain("line-clamp-4");
    expect(markup).toContain("Load more");
    expect(markup).toContain("aria-label=\"Actions for note by Taylor Morgan\"");
  });

  it("keeps expansion measurable while open and exposes matching accessible chevron controls", () => {
    const source = readFileSync("features/intake-requests/internal-notes-card.tsx", "utf8");
    expect(source).toContain("aria-expanded={expanded}");
    expect(source).toContain("Show more <ChevronDown");
    expect(source).toContain("Show less <ChevronUp");
    expect(source).toContain("measurementRef.current");
    expect(source).toContain("aria-hidden=\"true\"");
    expect(source).toContain("ResizeObserver(measure)");
  });

  it("keeps saved note list empty with a clear state and reports unavailable reads", () => {
    const empty = renderToStaticMarkup(createElement(InternalNotesCard, { requestId: "request-1", initialPage: { notes: [], noteCount: 0, hasMore: false, cursor: null } }));
    const unavailable = renderToStaticMarkup(createElement(InternalNotesCard, { requestId: "request-1", initialPage: null }));
    expect(empty).toContain("No internal notes yet.");
    expect(unavailable).toContain("Internal Notes are unavailable.");
    expect(unavailable).toContain("disabled=\"\"");
  });
});
