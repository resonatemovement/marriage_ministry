import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PEOPLE_TEAMS_INVALIDATION_EVENT, peopleTeamsTopics, subscribeToPeopleTeams } from "./people-teams-realtime";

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
    expect(migration).toContain("begin;");
    expect(migration.trimEnd().endsWith("commit;")).toBe(true);
  });
});
