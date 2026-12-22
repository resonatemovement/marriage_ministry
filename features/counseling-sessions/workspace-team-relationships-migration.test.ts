import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261219100000_workspace_team_relationship_reads.sql", "utf8");

describe("workspace team relationship read migration", () => {
  it("limits reads to active authenticated Coach/Counselor memberships and same-campus relationships", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("auth.uid() as profile_id");
    expect(sql).toContain("profile.status = 'active'");
    expect(sql).toContain("membership.ended_at is null");
    expect(sql).toContain("private.current_user_has_role(array['coach']::public.app_role[])");
    expect(sql).toContain("private.current_user_has_role(array['counselor']::public.app_role[])");
    expect(sql).toContain("scope.campus_id = campus.id and scope.ended_at is null");
    expect(sql).toContain("counselor.campus_id = coach.campus_id");
    expect(sql).toContain("coach.campus_id = counselor.campus_id");
  });

  it("returns display-only member details and grants execution only to authenticated users", () => {
    expect(sql).toContain("'first_name', profile.first_name, 'last_name', profile.last_name");
    expect(sql).toContain("'first_name', invitation.first_name");
    expect(sql).toContain("'last_name', invitation.last_name");
    expect(sql).not.toContain("invitation.token");
    expect(sql).not.toContain("invitation.email");
    expect(sql).toContain("revoke all on function public.get_current_workspace_team_relationships(text) from public, anon");
    expect(sql).toContain("grant execute on function public.get_current_workspace_team_relationships(text) to authenticated");
  });
});
