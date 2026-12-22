import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261218000651_pending_invitation_edit.sql", "utf8");
const verifier = readFileSync("supabase/tests/pending_invitation_edit.runtime.sql", "utf8");

describe("pending invitation edit migration security contract", () => {
  it("reserves edits and blocks concurrent invitation updates and acceptance", () => {
    expect(sql).toContain("pending_invitation_edit_claims");
    expect(sql).toMatch(/before update on public\.invitations\s+for each row execute function private\.reject_acceptance_during_invitation_edit/i);
    expect(sql).toMatch(/select \* into invitation from public\.invitations where id = target_invitation_id for update/i);
    expect(sql).toMatch(/invitation\.status <> 'pending'/i);
  });

  it("checks actor, target identity, and email conflicts before publishing updates", () => {
    expect(sql).toMatch(/private\.current_user_oversees_campus\(i\.campus_id\)/i);
    expect(sql).toMatch(/i\.intended_role in \('couple','coach','counselor'\)/i);
    expect(sql).toMatch(/r\.role <> invitation\.intended_role/i);
    expect(sql).toMatch(/from auth\.users u where lower\(u\.email\) = normalized_email/i);
    expect(sql).toMatch(/claim\.actor_id <> auth\.uid\(\)/i);
    expect(sql).toMatch(/invitation\.details_updated/i);
  });

  it("keeps rehearsal fixtures in a rollback-only transaction", () => {
    expect(verifier).toMatch(/\bbegin;/i);
    expect(verifier.trimEnd()).toMatch(/rollback;$/i);
    expect(verifier).toContain("APPROVED_PENDING_AND_MEMBER_ORDER_MIGRATIONS_SQL");
  });
});
