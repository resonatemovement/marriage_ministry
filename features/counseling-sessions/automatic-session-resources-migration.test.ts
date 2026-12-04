import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261204213300_auto_include_session_resources.sql", "utf8");
const options = migration.slice(migration.indexOf("create or replace function public.get_published_session_material_options"), migration.indexOf("revoke all on function public.get_published_session_material_options"));
const snapshot = migration.slice(migration.indexOf("create or replace function private.snapshot_selected_session_material"), migration.indexOf("revoke all on function private.snapshot_selected_session_material"));

describe("automatic Session Resource inclusion migration", () => {
  it("exposes only eligible published Pages and Resources while preserving the existing authorized RPC contract", () => {
    expect(options).toContain("returns table (");
    expect(options).toContain("session_template.status = 'published'");
    expect(options).toContain("private.current_user_has_role(");
    expect(options).toContain("array['super_admin', 'admin', 'campus_lead', 'coach', 'counselor']");
    expect(options).toContain("block.block_type = 'rich_text'");
    expect(options).toContain("block.block_type = 'video_link'");
    expect(options).toContain("block.block_type = 'library_resource' and resource.current_version_id is not null");
    expect(options).toContain("order by session_template.sequence_number, block.position, block.id");
    expect(migration).toContain("grant execute on function public.get_published_session_material_options() to authenticated");
  });

  it("accepts selected Pages only and includes valid published resources in authored order", () => {
    expect(snapshot).toContain("coalesce(target_selected_material_block_ids, '{}'::uuid[])");
    expect(snapshot).toContain("block.block_type = 'rich_text'");
    expect(snapshot).toContain("Duplicate Session Page selection");
    expect(snapshot).toContain("Selected Session Page is unavailable");
    expect(snapshot).toContain("block.block_type = 'video_link'");
    expect(snapshot).toContain("block.block_type = 'library_resource' and resource.current_version_id is not null");
    expect(snapshot).toContain("resource.current_version_id");
    expect(snapshot).toContain("order by block.position, block.id");
    expect(snapshot).toContain("if selected_count = 0 and automatically_included_count = 0 then");
    expect(snapshot).not.toMatch(/update public\.case_session_material_blocks|delete from public\.case_session_material_blocks/);
  });

  it("does not backfill existing snapshots or change saved recommendation flags", () => {
    expect(migration).not.toMatch(/update public\.session_material_blocks|update public\.case_session_material_blocks|delete from public\.case_session_material_blocks/);
    expect(migration).not.toMatch(/set is_recommended\s*=/i);
    expect(migration).toContain("revoke all on function private.snapshot_selected_session_material(uuid, uuid, uuid[])");
  });
});
