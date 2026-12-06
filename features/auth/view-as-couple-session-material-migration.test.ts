import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261206210403_view_as_couple_session_material_reads.sql", import.meta.url),
  "utf8",
);

describe("View As Couple Session Material RPCs (source contract only)", () => {
  it("derives the selected subject and exact active Couple case only from the verified context", () => {
    expect(migration).toContain("private.get_current_view_as_context()");
    expect(migration).toContain("view_context->>'actorProfileId' is distinct from actor_id::text");
    expect(migration).toContain("view_context->>'workspace' is distinct from 'couple'");
    expect(migration).toContain("view_context->>'readOnly' is distinct from 'true'");
    expect(migration).toContain("private.view_as_subject_holds_workspace(subject_id, 'couple')");
    expect(migration).toContain("subject_id = actor_id");
    expect(migration).toContain("if case_count <> 1 then return null");
    expect(migration).toContain("couple_group.group_type = 'couple'::public.group_type");
    expect(migration).toContain("couple_group.active");
  });

  it("returns only Couple-visible current/history sessions and blocks arbitrary case-session IDs", () => {
    expect(migration).toContain("public.get_view_as_couple_session_material_sessions()");
    expect(migration).toContain("public.get_view_as_couple_session_material(target_case_session_id uuid)");
    expect(migration).toContain("case_session.counseling_case_id = authorized_case_id");
    expect(migration).toContain("counseling_case.status = 'finished'::public.case_status");
    expect(migration).toContain("case_session.status = 'active'::public.case_session_status");
    expect(migration).toContain("case_session.status in ('active'::public.case_session_status, 'completed'::public.case_session_status)");
    expect(migration).not.toMatch(/session_material_blocks\s+authored|counselor_material|homework_answers|assessment_responses/i);
  });

  it("reads only immutable case-session material snapshots and pinned resource metadata", () => {
    expect(migration).toContain("from public.case_session_material_blocks material");
    expect(migration).toContain("material.case_session_id = case_session.id");
    expect(migration).toContain("resource_version.id = material.resource_version_id");
    expect(migration).toContain("'previewUrl', null");
    expect(migration).not.toMatch(/storage_path|signedUrl|createSignedUrl|storage\.from/i);
    expect(migration).not.toMatch(/insert\s+into|update\s+public\.|delete\s+from/i);
  });

  it("uses a fixed search path and grants only the authenticated RPC entry points", () => {
    expect((migration.match(/security definer\nset search_path = ''/g) ?? []).length).toBe(3);
    expect(migration).toContain("revoke all on function private.view_as_couple_case_id() from public, anon, authenticated, service_role");
    expect(migration).toContain("revoke all on function public.get_view_as_couple_session_material_sessions() from public, anon, service_role");
    expect(migration).toContain("revoke all on function public.get_view_as_couple_session_material(uuid) from public, anon, service_role");
    expect(migration).toContain("grant execute on function public.get_view_as_couple_session_material_sessions() to authenticated");
    expect(migration).toContain("grant execute on function public.get_view_as_couple_session_material(uuid) to authenticated");
    expect(migration).not.toContain("grant execute on function private.view_as_couple_case_id()");
  });
});
