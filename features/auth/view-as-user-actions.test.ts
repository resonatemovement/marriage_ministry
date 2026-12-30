import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  identity: null as null | { id: string; accountStage: string; roles: string[] },
  from: vi.fn(),
  rpc: vi.fn(),
  serviceFrom: vi.fn(),
  actor: null as null | { actorSessionId: string | null; identity: { id: string; accountStage: string; roles: string[] } },
  clearCookie: vi.fn(),
  setCookie: vi.fn(),
  createCookie: vi.fn(() => "signed-cookie"),
  clearWorkspace: vi.fn(),
  setWorkspace: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ getAuthenticatedIdentity: vi.fn(async () => mocks.identity) }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn(async () => ({ from: mocks.from, rpc: mocks.rpc })) }));
vi.mock("@/lib/auth/request-identity", () => ({
  isViewAsSigningConfigured: vi.fn(() => true),
  clearImpersonationCookie: mocks.clearCookie,
  createImpersonationCookieValue: mocks.createCookie,
  setImpersonationCookie: mocks.setCookie,
}));
vi.mock("@/lib/auth/identity", () => ({ getActorIdentityContext: vi.fn(async () => mocks.actor) }));
vi.mock("@/lib/auth/active-workspace", () => ({ clearActiveWorkspace: mocks.clearWorkspace, setActiveWorkspace: mocks.setWorkspace }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleSupabaseClient: vi.fn(() => ({ from: mocks.serviceFrom })) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("server-only", () => ({}));

import { endViewAsUser, searchViewAsUsers, startViewAsUser } from "./view-as-user-actions";

type SearchProfile = { id: string; first_name: string; last_name: string; email: string; status: string };
type SearchTeam = { id: string; name: string; group_type: string; group_members: { profile_id: string; ended_at: string | null; profile?: { first_name: string; last_name: string; email: string } | null }[]; invitations?: { first_name: string; last_name: string; email: string; status: string }[] };

function configureSearchMocks({ profileSearchRows, teamProfiles = [], roleRows, teamNameRows = [], teams = [] }: { profileSearchRows: SearchProfile[]; teamProfiles?: SearchProfile[]; roleRows: { profile_id: string; role: string }[]; teamNameRows?: SearchTeam[]; teams?: SearchTeam[] }) {
  mocks.from.mockImplementation((table: string) => {
    let profileIds: string[] = [];
    let groupNameSearch = false;
    const query = {
      select: vi.fn((selection: string) => { void selection; return query; }),
      eq: vi.fn(() => query),
      ilike: vi.fn((column: string) => { if (table === "groups" && column === "name") groupNameSearch = true; return query; }),
      in: vi.fn((column: string, values: string[]) => { if (table === "profiles" || table === "profile_roles" || column === "group_members.profile_id") profileIds = values; return query; }),
      is: vi.fn(() => query),
      limit: vi.fn(async () => ({ data: table === "profiles" ? profileSearchRows : table === "groups" ? teamNameRows : [], error: null })),
      then: (resolve: (value: unknown) => unknown) => {
        const data = table === "profiles"
          ? teamProfiles.filter((profile) => profileIds.includes(profile.id))
          : table === "profile_roles"
            ? roleRows.filter((row) => profileIds.includes(row.profile_id))
            : table === "groups" && !groupNameSearch ? teams : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return query;
  });
}

describe("Stage 2 View as User target search", () => {
  beforeEach(() => {
    mocks.identity = null;
    mocks.actor = null;
    mocks.from.mockReset();
    mocks.rpc.mockReset();
    mocks.rpc.mockResolvedValue({ data: { ok: true, session_id: "db-view-session" }, error: null });
    mocks.serviceFrom.mockReset();
    mocks.clearCookie.mockReset();
    mocks.clearCookie.mockResolvedValue(undefined);
    mocks.setCookie.mockReset();
    mocks.createCookie.mockClear();
    mocks.clearWorkspace.mockReset();
    mocks.clearWorkspace.mockResolvedValue(undefined);
    mocks.setWorkspace.mockReset();
    mocks.redirect.mockReset();
  });

  it("rejects unauthenticated and non-Super-Admin calls before querying profiles", async () => {
    expect(await searchViewAsUsers("Jordan")).toEqual({ status: "unauthorized" });
    mocks.identity = { id: "admin", accountStage: "active", roles: ["admin"] };
    expect(await searchViewAsUsers("Jordan")).toEqual({ status: "unauthorized" });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("requires an active Super Admin identity and returns only supported targets and minimal fields", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    const profileRows = [
      { id: "actor", first_name: "Actual", last_name: "Actor", email: "actor@example.test", status: "active" },
      { id: "couple", first_name: "Jordan", last_name: "Lee", email: "jordan@example.test", status: "active" },
      { id: "multi", first_name: "Casey", last_name: "Lane", email: "casey@example.test", status: "active" },
      { id: "admin", first_name: "Alex", last_name: "Admin", email: "alex@example.test", status: "active" },
      { id: "mixed-admin", first_name: "Morgan", last_name: "Admin", email: "mixed@example.test", status: "active" },
      { id: "inactive", first_name: "Inactive", last_name: "User", email: "inactive@example.test", status: "active" },
    ];
    const roleRows = [
      { profile_id: "actor", role: "super_admin" },
      { profile_id: "couple", role: "couple" },
      { profile_id: "multi", role: "coach" },
      { profile_id: "multi", role: "counselor" },
      { profile_id: "admin", role: "admin" },
      { profile_id: "admin", role: "super_admin" },
      { profile_id: "mixed-admin", role: "couple" },
      { profile_id: "mixed-admin", role: "admin" },
    ];
    configureSearchMocks({ profileSearchRows: profileRows, roleRows });

    const result = await searchViewAsUsers("jordan");

    expect(result).toEqual({
      status: "ok",
      users: [
        { id: "multi", displayName: "Casey Lane", email: "casey@example.test", workspaces: [{ role: "coach", label: "Coach", teamName: null }, { role: "counselor", label: "Counselor", teamName: null }] },
        { id: "couple", displayName: "Jordan Lee", email: "jordan@example.test", workspaces: [{ role: "couple", label: "Couple", teamName: null }] },
      ],
    });
    expect(mocks.from).toHaveBeenCalledWith("profiles");
    expect(mocks.from).toHaveBeenCalledWith("profile_roles");
    expect(mocks.from).toHaveBeenCalledTimes(6);
  });

  it("keeps two individuals from the same team as separate targets", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    const team = { id: "coach-team", name: "Stale label", group_type: "coach_team", group_members: [{ profile_id: "james", ended_at: null, profile: { first_name: "James", last_name: "Jacobs", email: "res.coach@mailinator.com" } }, { profile_id: "gina", ended_at: null, profile: { first_name: "Gina", last_name: "Jacobs", email: "res.coach2@mailinator.com" } }] };
    configureSearchMocks({
      profileSearchRows: [
        { id: "james", first_name: "James", last_name: "Jacobs", email: "res.coach@mailinator.com", status: "active" },
        { id: "gina", first_name: "Gina", last_name: "Jacobs", email: "res.coach2@mailinator.com", status: "active" },
      ],
      roleRows: [{ profile_id: "james", role: "coach" }, { profile_id: "gina", role: "coach" }],
      teams: [team],
    });

    const result = await searchViewAsUsers("Jacobs");

    expect(result).toMatchObject({
      status: "ok",
      users: [
        { id: "gina", displayName: "Gina Jacobs", workspaces: [{ role: "coach", label: "Coach", teamName: "James & Gina Jacobs" }] },
        { id: "james", displayName: "James Jacobs", workspaces: [{ role: "coach", label: "Coach", teamName: "James & Gina Jacobs" }] },
      ],
    });
  });

  it("matches an individual first name while preserving the team as secondary context", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    configureSearchMocks({
      profileSearchRows: [{ id: "gina", first_name: "Gina", last_name: "Jacobs", email: "res.coach2@mailinator.com", status: "active" }],
      roleRows: [{ profile_id: "gina", role: "coach" }],
      teams: [{ id: "coach-team", name: "James & Gina Jacobs", group_type: "coach_team", group_members: [{ profile_id: "gina", ended_at: null, profile: { first_name: "Gina", last_name: "Jacobs", email: "res.coach2@mailinator.com" } }] }],
    });

    const result = await searchViewAsUsers("Gina");

    expect(result).toMatchObject({ status: "ok", users: [{ id: "gina", displayName: "Gina Jacobs", email: "res.coach2@mailinator.com", workspaces: [{ role: "coach", teamName: "Gina Jacobs & Pending Member" }] }] });
  });

  it("matches a shared team name, deduplicates profile IDs, and keeps each member selectable", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    const team = { id: "counselor-team", name: "Stale label", group_type: "counselor_team", group_members: [{ profile_id: "john", ended_at: null, profile: { first_name: "John", last_name: "Wu", email: "res.counselor@mailinator.com" } }, { profile_id: "stacy", ended_at: null, profile: { first_name: "Stacy", last_name: "Wu", email: "res.counselor2@mailinator.com" } }] };
    configureSearchMocks({
      profileSearchRows: [],
      teamProfiles: [
        { id: "john", first_name: "John", last_name: "Wu", email: "res.counselor@mailinator.com", status: "active" },
        { id: "stacy", first_name: "Stacy", last_name: "Wu", email: "res.counselor2@mailinator.com", status: "active" },
      ],
      roleRows: [{ profile_id: "john", role: "counselor" }, { profile_id: "stacy", role: "counselor" }],
      teamNameRows: [team, team],
      teams: [team],
    });

    const result = await searchViewAsUsers("John & Stacy Wu");

    expect(result).toMatchObject({
      status: "ok",
      users: [
        { id: "john", displayName: "John Wu", workspaces: [{ role: "counselor", teamName: "John & Stacy Wu" }] },
        { id: "stacy", displayName: "Stacy Wu", workspaces: [{ role: "counselor", teamName: "John & Stacy Wu" }] },
      ],
    });
    if (result.status === "ok") expect(result.users.map(({ id }) => id)).toEqual(["john", "stacy"]);
  });

  it("does not query on too-short or too-long search strings", async () => {
    mocks.identity = { id: "actor", accountStage: "active", roles: ["super_admin"] };
    expect(await searchViewAsUsers("x")).toEqual({ status: "ok", users: [] });
    expect(await searchViewAsUsers("x".repeat(101))).toEqual({ status: "ok", users: [] });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("starts an active Couple target for an active Super Admin session", async () => {
    const actorId = "11111111-1111-4111-8111-111111111111";
    const targetId = "22222222-2222-4222-8222-222222222222";
    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: targetId, status: "active" }, error: null }
        : { data: [{ role: "couple" }], error: null };
      const builder = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => result),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      return builder;
    });
    const form = new FormData();
    form.set("targetProfileId", targetId);
    form.set("workspace", "couple");

    await startViewAsUser(form);

    expect(mocks.createCookie).toHaveBeenCalledWith(actorId, "session-1", targetId, "couple");
    expect(mocks.rpc).toHaveBeenCalledWith("request_view_as_session", { target_subject_id: targetId, target_workspace: "couple" });
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(mocks.setCookie.mock.invocationCallOrder[0]!);
    expect(mocks.setCookie).toHaveBeenCalledWith("signed-cookie");
    expect(mocks.setWorkspace).toHaveBeenCalledWith("couple");
    expect(mocks.redirect).toHaveBeenCalledWith("/workspace");
  });

  it("starts an active Counselor in the signed Counselor workspace", async () => {
    const actorId = "11111111-1111-4111-8111-111111111111";
    const targetId = "33333333-3333-4333-8333-333333333333";
    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles" ? { data: { id: targetId, status: "active" }, error: null } : { data: [{ role: "counselor" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    const form = new FormData();
    form.set("targetProfileId", targetId);
    form.set("workspace", "counselor");

    await startViewAsUser(form);

    expect(mocks.createCookie).toHaveBeenCalledWith(actorId, "session-1", targetId, "counselor");
    expect(mocks.setWorkspace).toHaveBeenCalledWith("counselor");
    expect(mocks.redirect).toHaveBeenCalledWith("/workspace");
  });

  it("starts an active Coach in the signed Coach workspace", async () => {
    const actorId = "11111111-1111-4111-8111-111111111111";
    const targetId = "44444444-4444-4444-8444-444444444444";
    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles" ? { data: { id: targetId, status: "active" }, error: null } : { data: [{ role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    const form = new FormData();
    form.set("targetProfileId", targetId);
    form.set("workspace", "coach");

    await startViewAsUser(form);

    expect(mocks.createCookie).toHaveBeenCalledWith(actorId, "session-1", targetId, "coach");
    expect(mocks.setWorkspace).toHaveBeenCalledWith("coach");
    expect(mocks.redirect).toHaveBeenCalledWith("/workspace");
  });

  it("starts the selected active Campus Lead profile in the signed Lead workspace", async () => {
    const actorId = "11111111-1111-4111-8111-111111111111";
    const targetId = "55555555-5555-4555-8555-555555555555";
    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles" ? { data: { id: targetId, status: "active" }, error: null } : { data: [{ role: "campus_lead" }, { role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    const form = new FormData();
    form.set("targetProfileId", targetId);
    form.set("workspace", "campus_lead");
    await startViewAsUser(form);
    expect(mocks.createCookie).toHaveBeenCalledWith(actorId, "session-1", targetId, "campus_lead");
    expect(mocks.setWorkspace).toHaveBeenCalledWith("campus_lead");
    expect(mocks.redirect).toHaveBeenCalledWith("/workspace");
  });

  it("rejects inactive, non-Couple, administrative, self, and non-Super-Admin targets", async () => {
    const actorId = "11111111-1111-4111-8111-111111111111";
    const targetId = "22222222-2222-4222-8222-222222222222";
    const form = new FormData();
    form.set("targetProfileId", targetId);
    form.set("workspace", "couple");
    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["admin"] } };
    await startViewAsUser(form);
    expect(mocks.serviceFrom).not.toHaveBeenCalled();

    mocks.actor = { actorSessionId: "session-1", identity: { id: actorId, accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: targetId, status: "inactive" }, error: null }
        : { data: [{ role: "couple" }, { role: "admin" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    await startViewAsUser(form);
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it("ends impersonation by clearing both state cookies before returning to Admin", async () => {
    await endViewAsUser();
    expect(mocks.rpc).toHaveBeenCalledWith("end_current_view_as_session");
    expect(mocks.clearCookie).toHaveBeenCalledOnce();
    expect(mocks.clearWorkspace).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledWith("/dashboard");
  });

  it("does not activate application impersonation when database session creation is denied", async () => {
    mocks.actor = { actorSessionId: "session-1", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: "33333333-3333-4333-8333-333333333333", status: "active" }, error: null }
        : { data: [{ role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    mocks.rpc.mockResolvedValue({ data: { ok: false, code: "not_available" }, error: null });
    const form = new FormData();
    form.set("targetProfileId", "33333333-3333-4333-8333-333333333333");
    form.set("workspace", "coach");

    await startViewAsUser(form);

    expect(mocks.setCookie).not.toHaveBeenCalled();
    expect(mocks.setWorkspace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("does not activate application impersonation when database session creation throws", async () => {
    mocks.actor = { actorSessionId: "session-1", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: "33333333-3333-4333-8333-333333333333", status: "active" }, error: null }
        : { data: [{ role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    mocks.rpc.mockRejectedValueOnce(new Error("database session unavailable"));
    const form = new FormData();
    form.set("targetProfileId", "33333333-3333-4333-8333-333333333333");
    form.set("workspace", "coach");

    await expect(startViewAsUser(form)).rejects.toThrow("database session unavailable");

    expect(mocks.setCookie).not.toHaveBeenCalled();
    expect(mocks.setWorkspace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("ends the newly started database session if application cookie activation fails", async () => {
    mocks.actor = { actorSessionId: "session-1", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: "33333333-3333-4333-8333-333333333333", status: "active" }, error: null }
        : { data: [{ role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    mocks.setCookie.mockRejectedValue(new Error("cookie write failed"));
    const form = new FormData();
    form.set("targetProfileId", "33333333-3333-4333-8333-333333333333");
    form.set("workspace", "coach");

    await startViewAsUser(form);

    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "request_view_as_session", { target_subject_id: "33333333-3333-4333-8333-333333333333", target_workspace: "coach" });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "get_current_view_as_context");
    expect(mocks.rpc).toHaveBeenNthCalledWith(3, "end_current_view_as_session");
    expect(mocks.clearCookie).toHaveBeenCalledOnce();
    expect(mocks.clearWorkspace).toHaveBeenCalledOnce();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("surfaces failed database cleanup instead of silently activating inconsistent View As state", async () => {
    mocks.actor = { actorSessionId: "session-1", identity: { id: "11111111-1111-4111-8111-111111111111", accountStage: "active", roles: ["super_admin"] } };
    mocks.serviceFrom.mockImplementation((table: string) => {
      const result = table === "profiles"
        ? { data: { id: "33333333-3333-4333-8333-333333333333", status: "active" }, error: null }
        : { data: [{ role: "coach" }], error: null };
      const builder = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
      return builder;
    });
    mocks.setCookie.mockRejectedValue(new Error("cookie write failed"));
    mocks.rpc
      .mockResolvedValueOnce({ data: { ok: true, session_id: "db-view-session" }, error: null })
      .mockResolvedValueOnce({ data: { actorProfileId: "actor", subjectProfileId: "subject" }, error: null })
      .mockResolvedValueOnce({ data: { ok: false }, error: null });
    const form = new FormData();
    form.set("targetProfileId", "33333333-3333-4333-8333-333333333333");
    form.set("workspace", "coach");

    await expect(startViewAsUser(form)).rejects.toThrow("database session could not be ended");

    expect(mocks.clearCookie).not.toHaveBeenCalled();
    expect(mocks.clearWorkspace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("leaves application impersonation active when database session termination fails", async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, code: "not_available" }, error: null });

    await endViewAsUser();

    expect(mocks.clearCookie).not.toHaveBeenCalled();
    expect(mocks.clearWorkspace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
