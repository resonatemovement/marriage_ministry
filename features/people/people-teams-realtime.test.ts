import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DASHBOARD_INVALIDATION_EVENT, PEOPLE_TEAMS_INVALIDATION_EVENT, peopleTeamsTopics, subscribeToPeopleTeams } from "./people-teams-realtime";

type TestChannel = {
  callback: (() => void) | null;
  status: ((status: string, error?: unknown) => void) | null;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
};

function makeClient() {
  const channels: { topic: string; options: unknown; instance: TestChannel }[] = [];
  const removeChannel = vi.fn(async () => "ok");
  const client = {
    channel: vi.fn((topic: string, options: unknown) => {
      const instance: TestChannel = {
        callback: null,
        status: null,
        on: vi.fn((_type: string, _filter: unknown, callback: () => void) => { instance.callback = callback; return instance; }),
        subscribe: vi.fn((callback: (status: string, error?: unknown) => void) => { instance.status = callback; return instance; }),
      };
      channels.push({ topic, options, instance });
      return instance;
    }),
    removeChannel,
  };
  return { client, channels, removeChannel };
}

describe("People & Teams private Realtime invalidation", () => {
  afterEach(() => vi.useRealTimers());

  it("builds only unique admin or authorized team/campus topics", () => {
    expect(peopleTeamsTopics({ adminList: true, teamIds: ["ignored"] })).toEqual(["people:admin"]);
    expect(peopleTeamsTopics({ teamIds: ["team-a", "team-a", ""], campusIds: ["campus-a", "campus-a"] })).toEqual([
      "people:team:team-a",
      "people:campus:campus-a",
    ]);
  });

  it("keeps Campus Lead subscriptions limited to the explicitly authorized campuses", () => {
    expect(peopleTeamsTopics({ campusIds: ["hayward-campus", "hayward-campus"] })).toEqual([
      "people:campus:hayward-campus",
    ]);
    expect(peopleTeamsTopics({ campusIds: ["oakland-campus"] })).not.toContain("people:campus:hayward-campus");
  });

  it("joins private channels and coalesces bursts into one refresh", () => {
    vi.useFakeTimers();
    const { client, channels } = makeClient();
    const refresh = vi.fn();
    subscribeToPeopleTeams({ topics: ["people:team:team-a", "people:team:team-a"], client: client as never, refresh, refreshDelayMs: 100 });

    expect(channels).toHaveLength(1);
    expect(channels[0].options).toEqual({ config: { private: true } });
    expect(channels[0].instance.on).toHaveBeenCalledWith("broadcast", { event: PEOPLE_TEAMS_INVALIDATION_EVENT }, expect.any(Function));
    channels[0].instance.callback?.();
    channels[0].instance.callback?.();
    vi.advanceTimersByTime(100);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("subscribes to the payload-minimal Dashboard event only when requested", () => {
    vi.useFakeTimers();
    const { client, channels } = makeClient();
    const refresh = vi.fn();
    subscribeToPeopleTeams({ topics: ["people:campus:campus-a"], client: client as never, refresh, dashboardInvalidation: true, refreshDelayMs: 80 });
    expect(channels).toHaveLength(1);
    expect(channels[0].instance.on).toHaveBeenCalledWith("broadcast", { event: DASHBOARD_INVALIDATION_EVENT }, expect.any(Function));
    channels[0].instance.callback?.();
    vi.advanceTimersByTime(80);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes after channel recovery to catch missed broadcasts", () => {
    vi.useFakeTimers();
    const { client, channels } = makeClient();
    const refresh = vi.fn();
    subscribeToPeopleTeams({ topics: ["people:team:team-a"], client: client as never, refresh, refreshDelayMs: 100 });
    const status = channels[0].instance.status!;
    status("SUBSCRIBED");
    vi.advanceTimersByTime(100);
    expect(refresh).not.toHaveBeenCalled();

    status("CHANNEL_ERROR", new Error("temporary disconnect"));
    status("SUBSCRIBED");
    vi.advanceTimersByTime(100);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("removes every channel and cancels queued refreshes on cleanup", () => {
    vi.useFakeTimers();
    const { client, channels, removeChannel } = makeClient();
    const refresh = vi.fn();
    const unsubscribe = subscribeToPeopleTeams({ topics: ["people:team:team-a", "people:campus:campus-a"], client: client as never, refresh, refreshDelayMs: 100 });
    channels[0].instance.callback?.();
    unsubscribe();
    vi.advanceTimersByTime(100);
    expect(refresh).not.toHaveBeenCalled();
    expect(removeChannel).toHaveBeenCalledTimes(2);
  });

  it("mounts invalidation on People list and authorized team detail routes", () => {
    const peoplePage = readFileSync(join(process.cwd(), "features/people/people-page.tsx"), "utf8");
    const peopleDetailRoute = readFileSync(join(process.cwd(), "app/people/[recordId]/page.tsx"), "utf8");
    const coachRoute = readFileSync(join(process.cwd(), "app/workspace/coaches/[coachId]/page.tsx"), "utf8");
    const counselorRoute = readFileSync(join(process.cwd(), "app/workspace/counselors/[counselorId]/page.tsx"), "utf8");
    const realtimeClient = readFileSync(join(process.cwd(), "features/people/people-teams-realtime.tsx"), "utf8");
    expect(peoplePage).toContain("<PeopleTeamsRealtime adminList={isAdmin}");
    expect(peopleDetailRoute).toContain("<PeopleTeamsRealtime teamIds={[detail.id]}");
    expect(peopleDetailRoute).toContain("!identity.isImpersonating");
    expect(coachRoute).toContain("<PeopleTeamsRealtime teamIds={[detail.id]}");
    expect(counselorRoute).toContain("<PeopleTeamsRealtime teamIds={[detail.id]}");
    expect(realtimeClient).toContain("startAuthReadyRealtimeSubscription");
    expect(realtimeClient).toContain("createRealtimeStatusHandler");
    expect(realtimeClient).toContain("router.refresh()");
  });

  it("mounts the Dashboard event listener in both existing Admin and Campus Lead topics", () => {
    const dashboard = readFileSync(join(process.cwd(), "features/dashboard/dashboard-page.tsx"), "utf8");
    expect(dashboard).toContain("<PeopleTeamsRealtime adminList dashboardInvalidation />");
    expect(dashboard).toContain("<PeopleTeamsRealtime campusIds={campusOversightResult?.campusIds ?? []} dashboardInvalidation />");
  });

  it("mounts one campus subscription at the Workspace route and refreshes assignment context when opened", () => {
    const workspace = readFileSync(join(process.cwd(), "app/workspace/page.tsx"), "utf8");
    const countTiles = readFileSync(join(process.cwd(), "features/campus-lead/campus-team-count-tiles.tsx"), "utf8");
    const assignmentDialog = readFileSync(join(process.cwd(), "features/people/people-detail-actions.tsx"), "utf8");
    expect(workspace).toContain("<PeopleTeamsRealtime campusIds={campusOversight.campusIds} />");
    expect(workspace).toContain("<PeopleTeamsRealtime teamIds={teamIds} />");
    expect(workspace.match(/<PeopleTeamsRealtime teamIds=\{teamIds\}/g)).toHaveLength(2);
    expect(workspace).toContain("!identity.isImpersonating");
    expect(countTiles).not.toContain("PeopleTeamsRealtime");
    expect(assignmentDialog).toContain("if (action === \"assign-team\" || action === \"reassign-team\") router.refresh()");
  });
});

describe("Dashboard Intake Realtime migration and rollback contract", () => {
  const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261221194434_dashboard_intake_realtime_invalidation.sql"), "utf8");
  const verifier = readFileSync(join(process.cwd(), "supabase/tests/dashboard_intake_realtime.runtime.sql"), "utf8");

  it("uses existing private organization and campus topics with no Intake payload", () => {
    expect(migration).toContain("private.send_people_realtime_signal('people:admin', 'dashboard_invalidated')");
    expect(migration).toContain("'people:campus:' || old.campus_id::text");
    expect(migration).toContain("'people:campus:' || new.campus_id::text");
    expect(migration).toContain("after insert or update of status, campus_id on public.intake_requests");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("revoke all on function private.notify_dashboard_intake_change() from public, anon, authenticated");
    expect(migration).not.toContain("alter publication");
    expect(migration).not.toContain("jsonb_build_object('request'");
  });

  it("prepares rollback-only assertions for insert/status/campus routing and role isolation", () => {
    expect(verifier).toContain("-- APPROVED_MIGRATION_SQL");
    expect(verifier).toContain("public.create_intake_request");
    expect(verifier).toContain("set local role service_role");
    expect(verifier).toContain("set local role authenticated");
    expect(verifier).toContain("outside_topic_as_lead <> 0");
    expect(verifier).toContain("admin_topic_as_other_lead <> 0");
    expect(verifier).toContain("Unrelated actor read a Dashboard invalidation topic");
    expect(verifier).toContain("Split-campus Couple was not deduplicated");
    expect(verifier.trimEnd().endsWith("rollback;")).toBe(true);
    expect(verifier).not.toMatch(/\bcommit\s*;/i);
    expect(verifier).not.toContain("send_email");
  });
});

describe("People & Teams Realtime migration security contract", () => {
  const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261214232317_people_teams_private_realtime_invalidation.sql"), "utf8");

  it("uses private broadcasts with a minimal payload and no client send policy", () => {
    expect(migration).toContain("private => true");
    expect(migration).toContain("jsonb_build_object('changed', true)");
    expect(migration).not.toMatch(/create\s+policy[\s\S]*?on\s+realtime\.messages\s+for\s+insert/i);
    expect(migration).not.toContain("jsonb_build_object('row'");
  });

  it("authorizes admin, active team, and overseen-campus topics through existing permission helpers", () => {
    expect(migration).toContain("private.current_user_has_role(array['super_admin', 'admin']::public.app_role[])");
    expect(migration).toContain("private.current_user_is_active()");
    expect(migration).toContain("private.current_user_can_access_group(split_part(realtime.topic(), ':', 3)::uuid)");
    expect(migration).toContain("private.current_user_oversees_campus(split_part(realtime.topic(), ':', 3)::uuid)");
    expect(migration).toContain("on realtime.messages as restrictive for select to authenticated");
    expect(migration).not.toMatch(/to\s+(public|anon)\s+using/i);
  });

  it("covers identity, invitation, membership, assignment, supervision, retirement, and deletion changes", () => {
    for (const table of ["profiles", "profile_roles", "invitations", "groups", "group_members", "case_assignments", "counseling_cases", "supervision_assignments", "campus_lead_assignments", "campus_lead_coach_assignments", "campus_lead_counselor_assignments"]) {
      expect(migration).toContain(`create trigger notify_people_scope_change_${table}`);
      expect(migration).toMatch(new RegExp(`on public\\.${table}\\s+for each row execute function private\\.notify_people_scope_change`, "i"));
    }
    expect(migration).toContain("before insert or update or delete on public.profiles");
    expect(migration).toContain("before insert or update or delete on public.groups");
    expect(migration).toContain("before insert or update or delete on public.invitations");
    expect(migration).toContain("onboarding_completed_at");
    expect(migration).toContain("old_row -> 'status'");
    expect(migration).toContain("old_row -> 'phone'");
    expect(migration).toContain("new_row -> 'phone'");
    expect(migration).toContain("old_row -> 'ended_at'");
    expect(migration).toContain("old_row -> 'active'");
    expect(migration).toContain("new_row -> 'active'");
    expect(migration).toContain("old_row -> 'campus_id'");
    expect(migration).toContain("new_row -> 'campus_id'");
    expect(migration).toMatch(/when 'groups' then\s+changed := row\(old_row -> 'group_type', old_row -> 'campus_id', old_row -> 'active', old_row -> 'name'\)\s+is distinct from row\(new_row -> 'group_type', new_row -> 'campus_id', new_row -> 'active', new_row -> 'name'\)/);
    expect(migration).toMatch(/when 'profiles' then[\s\S]*?old_row -> 'onboarding_completed_at'[\s\S]*?new_row -> 'onboarding_completed_at'/);
    expect(migration).toMatch(/if tg_table_name = 'groups' then[\s\S]*?broadcast_people_eligibility_invalidation\(\(old_row ->> 'campus_id'\)::uuid\)[\s\S]*?broadcast_people_eligibility_invalidation\(\(new_row ->> 'campus_id'\)::uuid\)/);
    expect(migration).toContain("begin;");
    expect(migration.trimEnd().endsWith("commit;")).toBe(true);
  });

  it("broadcasts supervision assignment, reassignment, and unassignment to old and new team scopes", () => {
    expect(migration).toMatch(/if tg_table_name = 'supervision_assignments' then[\s\S]*?array\[\(old_row ->> 'coach_group_id'\)::uuid, \(old_row ->> 'counselor_group_id'\)::uuid, \(new_row ->> 'coach_group_id'\)::uuid, \(new_row ->> 'counselor_group_id'\)::uuid\][\s\S]*?broadcast_people_team_invalidation\(target_group_id, target_group_type, target_campus_id\)/);
    expect(migration).toMatch(/create trigger notify_people_scope_change_supervision_assignments[\s\S]*?before insert or update or delete on public\.supervision_assignments/i);
  });
});
