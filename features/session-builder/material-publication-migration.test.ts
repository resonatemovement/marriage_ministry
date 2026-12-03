import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const duplicateGuard = readFileSync(join(process.cwd(), "supabase/migrations/20261203182539_prevent_duplicate_material_publications.sql"), "utf8");
const originalSessionPublication = readFileSync(join(process.cwd(), "supabase/migrations/20260924090000_session_builder_transactional_persistence.sql"), "utf8");

describe("material publication duplicate guards", () => {
  it("keeps Counselor Material comparison and publication inside the authorized locked RPC", () => {
    const sessionLock = duplicateGuard.indexOf("from public.sessions where id = target_session_id for update");
    const noOpGuard = duplicateGuard.indexOf("if requested_content = published_content then");
    const draftWrite = duplicateGuard.indexOf("delete from public.session_counselor_material_pages where version_id = draft_row.id");
    const publishWrite = duplicateGuard.indexOf("set status = 'published', published_at = now(), published_by = actor");
    expect(sessionLock).toBeGreaterThanOrEqual(0);
    expect(noOpGuard).toBeGreaterThan(sessionLock);
    expect(draftWrite).toBeGreaterThan(noOpGuard);
    expect(publishWrite).toBeGreaterThan(noOpGuard);
    expect(duplicateGuard).toContain("or (select private.current_user_has_role(array['couple']::public.app_role[])) then");
    expect(duplicateGuard).toContain("array['admin', 'super_admin']::public.app_role[]");
    expect(duplicateGuard).toContain("Counselor Material Draft changed. Reload before saving.");
    expect(duplicateGuard).toContain("'publishedPages', published_page_data");
    expect(duplicateGuard).toContain("revoke all on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) from public, anon, authenticated");
    expect(duplicateGuard).toContain("grant execute on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) to authenticated");
  });

  it("compares ordered page output without treating generated page IDs as published content", () => {
    expect(duplicateGuard).toContain("'title', page.value -> 'title', 'richTextContent', page.value -> 'richTextContent'");
    expect(duplicateGuard).toContain("order by page.ordinality");
    expect(duplicateGuard).toContain("'title', page.title, 'richTextContent', page.rich_text_content");
    expect(duplicateGuard).toContain("order by page.position");
    expect(duplicateGuard).not.toContain("'id', page.value -> 'id'");
  });

  it("retains Session Material's one-time Draft-to-Published transition guard", () => {
    expect(originalSessionPublication).toContain("select * into session_row from public.sessions where id = target_session_id for update");
    expect(originalSessionPublication).toContain("if target_intent = 'publish' and session_row.status <> 'draft' then");
    expect(originalSessionPublication).toContain("raise exception 'Only a Draft Session can be published'");
  });
});
