import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getProfilePhotoUrl: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: mocks.getProfilePhotoUrl }));

import { getIntakeInternalNotePage } from "./internal-note-queries";

describe("authorized Intake note page query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProfilePhotoUrl.mockResolvedValue("https://photos.example/signed");
  });

  it("requests the bounded stable page and resolves only the authorized author photo path", async () => {
    mocks.rpc.mockResolvedValue({ data: {
      notes: [{
        id: "note-id", body: "Staff update", author_profile_id: "profile-id", author_name: "Alex Morgan",
        author_role: "campus_lead", author_photo_path: "profile-photos/profile-id.avif",
        created_at: "2026-12-22T10:00:00.000Z", updated_at: "2026-12-22T10:00:00.000Z",
        edited_at: null, can_edit: true, can_delete: true,
      }], note_count: 12, has_more: true,
    }, error: null });

    const page = await getIntakeInternalNotePage("request-id", { cursor: { createdAt: "2026-12-21T10:00:00.000Z", noteId: "prior-id" }, limit: 30 });

    expect(mocks.rpc).toHaveBeenCalledWith("get_intake_notes", {
      target_request_id: "request-id",
      target_before_created_at: "2026-12-21T10:00:00.000Z",
      target_before_note_id: "prior-id",
      target_page_size: 10,
    });
    expect(mocks.getProfilePhotoUrl).toHaveBeenCalledWith("profile-photos/profile-id.avif");
    expect(page).toEqual({
      notes: [{
        id: "note-id", body: "Staff update", authorProfileId: "profile-id", authorName: "Alex Morgan",
        authorRole: "campus_lead", authorPhotoUrl: "https://photos.example/signed",
        createdAt: "2026-12-22T10:00:00.000Z", updatedAt: "2026-12-22T10:00:00.000Z",
        editedAt: null, canEdit: true, canDelete: true,
      }],
      noteCount: 12,
      hasMore: true,
      cursor: { createdAt: "2026-12-22T10:00:00.000Z", noteId: "note-id" },
    });
  });

  it("returns a controlled unavailable state when the authorized RPC reports an error", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not authorized" } });
    await expect(getIntakeInternalNotePage("request-id")).resolves.toBeNull();
    expect(mocks.getProfilePhotoUrl).not.toHaveBeenCalled();
  });
});
