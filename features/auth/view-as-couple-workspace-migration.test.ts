import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261206174506_view_as_couple_workspace_read_summary.sql", import.meta.url),
  "utf8",
);

describe("View As Couple Workspace overview RPC (source contract)", () => {
  it("accepts no browser-selected subject or record identifiers and requires a trusted Couple context", () => {
    expect(migration).toContain("create function public.get_view_as_couple_workspace_summary()");
    expect(migration).toContain("private.get_current_view_as_context()");
    expect(migration).toContain("view_context->>'actorProfileId' is distinct from actor_id::text");
    expect(migration).toContain("view_context->>'workspace' is distinct from 'couple'");
    expect(migration).toContain("view_context->>'readOnly' is distinct from 'true'");
    expect(migration).toContain("private.view_as_subject_holds_workspace(subject_id, 'couple')");
    expect(migration).toContain("subject_id = actor_id");
  });

  it("fails closed on ambiguous membership and restricts case membership to the selected active Couple", () => {
    expect(migration).toContain("if case_count <> 1 then return null");
    expect(migration).toContain("member_row.profile_id = subject_id");
    expect(migration).toContain("member_row.ended_at is null");
    expect(migration).toContain("couple_group.group_type = 'couple'::public.group_type");
    expect(migration).toContain("couple_group.active");
    expect(migration).toContain(") = 2");
  });

  it("captures the case row and Couple name through one PL/pgSQL record target", () => {
    expect(migration).toMatch(/target_case_and_name record;/);
    expect(migration).toMatch(
      /select counseling_case as case_row, couple_group\.name as couple_name\s+into target_case_and_name[\s\S]*?target_case := target_case_and_name\.case_row;\s+target_couple_name := target_case_and_name\.couple_name;/,
    );
    expect(migration).not.toMatch(/into target_case\s*,\s*target_couple_name/);
  });

  it("returns only Couple overview fields and the selected subject's Homework status", () => {
    for (const field of [
      "'caseId'",
      "'coupleName'",
      "'partners'",
      "'status'",
      "'completed'",
      "'totalSessions'",
      "'currentSession'",
      "'nextMeeting'",
      "'homeworkRequired'",
      "'homework'",
    ]) expect(migration).toContain(field);

    expect(migration).toContain("progress.profile_id = subject_id");
    expect(migration).not.toMatch(/homework_answers|counselor_material|assessment_responses|profile\.email|profile\.phone|signedUrl/i);
  });

  it("selects the current Session meeting even when that Session has no Homework", () => {
    const meetingSelection = migration.slice(
      migration.indexOf("if current_session is not null then"),
      migration.indexOf("if next_meeting is null then"),
    );

    expect(meetingSelection).toContain("meeting.case_session_id = (current_session->>'caseSessionId')::uuid");
    expect(meetingSelection).not.toContain("target_homework_revision_id");
  });

  it("uses a fixed search path and grants execute only to authenticated callers", () => {
    expect(migration).toContain("security definer\nset search_path = ''");
    expect(migration).toContain("revoke all on function public.get_view_as_couple_workspace_summary() from public, anon, service_role");
    expect(migration).toContain("grant execute on function public.get_view_as_couple_workspace_summary() to authenticated");
  });
});
