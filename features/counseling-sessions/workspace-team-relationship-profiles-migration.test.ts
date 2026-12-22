import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261219120000_workspace_team_relationship_profiles.sql"), "utf8");

describe("workspace relationship profile read migration", () => {
  it("returns details only for the requested team in the existing caller-authorized relationship projection", () => {
    expect(migration).toContain("public.get_current_workspace_team_relationships(target_workspace) relationship");
    expect(migration).toContain("relationship.team_id = target_team_id");
    expect(migration).toContain("target_workspace = 'coach' and relationship.relationship_type in ('campus_lead', 'counselor')");
    expect(migration).toContain("target_workspace = 'counselor' and relationship.relationship_type in ('campus_lead', 'coach')");
    expect(migration).toContain("'photo_path', profile.photo_path");
    expect(migration).toContain("'email', profile.email");
    expect(migration).toContain("'phone', profile.phone");
    expect(migration).toContain("invitation.status = 'pending'");
    expect(migration).toContain("team.updated_at");
    expect(migration).not.toContain("target_workspace = 'campus_lead'");
    expect(migration).not.toMatch(/'[^']*(?:token|secret|credential)[^']*'/i);
  });

  it("restricts execution to authenticated users and uses a fixed search path", () => {
    expect(migration).toContain("security definer\nset search_path = ''");
    expect(migration).toContain("revoke all on function public.get_current_workspace_team_relationship_profile(text, uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.get_current_workspace_team_relationship_profile(text, uuid) to authenticated");
  });
});
