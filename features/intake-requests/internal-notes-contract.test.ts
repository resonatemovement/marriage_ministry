import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261223163409_intake_internal_notes.sql", "utf8").toLowerCase();
const runtime = readFileSync("supabase/tests/intake_internal_notes.runtime.sql", "utf8").toLowerCase();
const route = readFileSync("app/intake-requests/[requestId]/page.tsx", "utf8");
const card = readFileSync("features/intake-requests/internal-notes-card.tsx", "utf8");
const actions = readFileSync("features/intake-requests/internal-note-actions.ts", "utf8");

describe("Intake Internal Notes authorized integration contract", () => {
  it("uses canonical active Intake authorization and denies direct note table access", () => {
    expect(migration).toContain("private.current_user_can_manage_intake(target_request_id)");
    expect(migration).toContain("private.current_user_is_active()");
    expect(migration).toContain("alter table public.intake_notes enable row level security");
    expect(migration).toContain("revoke all on public.intake_notes, public.intake_note_revisions from public, anon, authenticated, service_role");
    expect(migration).toContain("grant execute on function public.get_intake_notes");
    expect(migration).toContain("grant execute on function public.create_intake_note");
    expect(migration).toContain("grant execute on function public.update_intake_note");
    expect(migration).toContain("grant execute on function public.delete_intake_note");
  });

  it("derives immutable authorship snapshots and appends create/edit/delete revisions", () => {
    expect(migration).toContain("author_profile_id, author_name, author_role, author_photo_path, body");
    expect(migration).toContain("insert into public.intake_note_revisions");
    expect(migration).toContain("insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)");
    expect(migration).toContain("'intake_note.created'");
    expect(migration).toContain("'intake_note.edited'");
    expect(migration).toContain("'intake_note.deleted'");
    expect(migration).toContain("'created'");
    expect(migration).toContain("'edited'");
    expect(migration).toContain("'deleted'");
    expect(migration).toContain("v_note.author_profile_id <> v_actor and v_actor_role not in ('super_admin', 'admin')");
    expect(migration).toContain("v_note.author_profile_id <> v_actor then raise exception 'only the original author");
    expect(migration).toContain("set deleted_at = v_deleted_at");
    expect(migration).toContain("target_expected_updated_at is distinct from v_note.updated_at");
  });

  it("uses idempotent creation, stable bounded pagination, and Intake-delete cascade handling", () => {
    expect(migration).toContain("submission_id uuid not null unique");
    expect(migration).toContain("on conflict (submission_id) do nothing");
    expect(migration).toContain("(note.created_at, note.id) < (target_before_created_at, target_before_note_id)");
    expect(migration).toContain("limit v_page_size + 1");
    expect(migration).toContain("references public.intake_requests(id) on delete cascade");
    expect(migration).not.toContain("case_notes");
    expect(migration).not.toContain("send_email");
  });

  it("uses the existing private minimal Realtime signal for Admin and authorized campus topics", () => {
    expect(migration).toContain("private.send_people_realtime_signal('people:admin', 'people_teams_invalidated')");
    expect(migration).toContain("'people:campus:' || v_campus_id::text");
    expect(migration).not.toContain("pg_notify");
    expect(runtime).toContain("private.notify_intake_note_change()");
    expect(runtime).toContain("payload-minimal");
  });

  it("scopes page subscriptions, omits them in View As, and database-guards every write", () => {
    expect(route).toContain("!identity.isImpersonating ? <PeopleTeamsRealtime");
    expect(route).toContain("adminList={isAdmin}");
    expect(route).toContain("campusIds={!isAdmin && request.campusId ? [request.campusId] : []}");
    expect(actions.match(/viewAsWriteBlockMessage\(\)/g)?.length).toBe(1);
    expect(migration).toContain("public.assert_view_as_writes_allowed()");
    expect(card).toContain("setEditor((current) => current ? { ...current, body: event.target.value } : current)");
    expect(card).toContain("setEditor(null)");
    expect(card).toContain("disabled={pending || noteSaveDisabled");
  });

  it("prepares rollback-only authenticated coverage for role, campus, author, edit, delete, paging, View As and anonymous cases", () => {
    expect(runtime.startsWith("-- rollback-only")).toBe(true);
    for (const expected of [
      "campus lead same-campus note create",
      "campus lead cross-campus read denial",
      "coach denied from intake notes",
      "duplicate submission id is idempotent",
      "stable pagination returns ten then one",
      "stale-write denial",
      "database view as mutation denial",
      "anonymous note read",
      "rollback;",
    ]) expect(runtime).toContain(expected);
  });
});
