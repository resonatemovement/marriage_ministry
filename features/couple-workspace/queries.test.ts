import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({ failed: null as "caseResult" | "meetingsResult" | "caseSessionResult" | "homeworkStatusResult" | null, impersonating: false }));
const createServerSupabaseClient = vi.hoisted(() => vi.fn());
const getCurrentCoupleCounselor = vi.hoisted(() => vi.fn());
const getCounselingContactDetail = vi.hoisted(() => vi.fn());
const selection = vi.hoisted(() => ({ homework: "", ownProgressFilter: "", activeCaseSession: true, assessmentError: false, meetingsColumns: "", meetings: [] as Array<Record<string, string | null>> }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient }));
vi.mock("./read-context", () => ({ getCoupleReadContext: async (profileId: string) => ({ caseId: "case-id", client: await createServerSupabaseClient(), isImpersonating: state.impersonating, profileId }) }));
vi.mock("@/lib/storage/profile-photo", () => ({ getProfilePhotoUrl: vi.fn() }));
vi.mock("@/features/resource-library/server", () => ({ getResourceDetail: vi.fn(), signedResourceAccess: vi.fn() }));
vi.mock("@/features/counseling-contacts/queries", () => ({ getCurrentCoupleCounselor, getCounselingContactDetail }));

import { getCoupleWorkspaceData } from "./queries";

const failure = { message: "policy failure", code: "42501", details: "RLS policy denied access", hint: "Review the read policy" };
const caseData: { id: string; status: string; closed_at: string | null; couple: { name: string; group_members: { ended_at: string | null; profile: { id: string; first_name: string; last_name: string; gender: "male" | "female"; email: string; photo_path: null } }[] } } = { id: "case-id", status: "active", closed_at: null, couple: { name: "Alex & Jordan", group_members: [] } };
function result(label: "caseResult" | "meetingsResult" | "caseSessionResult" | "homeworkStatusResult", data: unknown) {
  return Promise.resolve(state.failed === label ? { data: null, error: failure } : { data, error: null });
}

beforeEach(() => {
  state.failed = null;
  state.impersonating = false;
  caseData.status = "active";
  caseData.closed_at = null;
  caseData.couple = { name: "Alex & Jordan", group_members: [] };
  selection.homework = "";
  selection.ownProgressFilter = "";
  selection.activeCaseSession = true;
  selection.assessmentError = false;
  selection.meetingsColumns = "";
  selection.meetings = [{ case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-02T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: null, created_at: "2026-12-29T10:00:00.000Z" }];
  getCurrentCoupleCounselor.mockResolvedValue({ caseId: "case-id", id: "counselor-team", name: "Counselor Team" });
  getCounselingContactDetail.mockResolvedValue(null);
  createServerSupabaseClient.mockResolvedValue({
    rpc: vi.fn(() => Promise.resolve({ data: [{ counseling_case_id: "case-id", campus_lead_name: null, coach_name: null, counselor_name: null, published_session_count: 3 }], error: null })),
    from: vi.fn((table: string) => {
      if (table === "counseling_cases") return { select: () => ({ eq: () => ({ maybeSingle: () => result("caseResult", caseData) }) }) };
      if (table === "case_session_meetings") return { select: (columns: string) => { selection.meetingsColumns = columns; return { eq: () => ({ order: () => result("meetingsResult", selection.meetings) }) }; } };
      if (table === "case_sessions") return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => result("caseSessionResult", selection.activeCaseSession ? { id: "case-session-id", session_id: "session-id", actual_sequence: 1, template_sequence_number: 2, title: "Connection", status: "active", homework_assignment_revision_id: "revision-id" } : null) }) }) }) };
      if (table === "assessment_participant_assignments") return { select: () => ({ eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: selection.assessmentError ? failure : null }) }) }) }) };
      return { select: (columns: string) => {
        selection.homework = columns;
        return { eq: (column: string, revisionId: string) => ({ eq: (profileColumn: string, profileId: string) => {
          selection.ownProgressFilter = `${column}:${revisionId}|${profileColumn}:${profileId}`;
          return { maybeSingle: () => result("homeworkStatusResult", { status: "in_progress" }) };
        } }) };
      } };
    }),
  });
});

describe("Couple Workspace query diagnostics", () => {
  it("derives completion only from the authoritative finished status", async () => {
    caseData.status = "finished";
    caseData.closed_at = "2026-10-15T22:13:44Z";
    expect((await getCoupleWorkspaceData("partner-one"))?.completed).toBe(true);
    caseData.status = "inactive";
    expect((await getCoupleWorkspaceData("partner-one"))?.completed).toBe(false);
  });

  it("uses active current profiles, not a stale or historical Couple label", async () => {
    caseData.couple = {
      name: "Adam Butcher & Anna Chens",
      group_members: [
        { ended_at: null, profile: { id: "ellen-id", first_name: "Ellen", last_name: "Parker", gender: "female", email: "ellen@example.test", photo_path: null } },
        { ended_at: "2026-01-01T00:00:00Z", profile: { id: "adam-id", first_name: "Adam", last_name: "Butcher", gender: "male", email: "adam@example.test", photo_path: null } },
        { ended_at: null, profile: { id: "matt-id", first_name: "Matt", last_name: "Murdock", gender: "male", email: "matt@example.test", photo_path: null } },
      ],
    };

    const data = await getCoupleWorkspaceData("matt-id");

    expect(data?.coupleName).toBe("Matt Murdock & Ellen Parker");
    expect(data?.partners.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: "matt-id", name: "Matt Murdock" },
      { id: "ellen-id", name: "Ellen Parker" },
    ]);
  });

  it("does not query participant Homework assignments when the active Session has no revision", () => {
    const source = readFileSync("features/couple-workspace/queries.ts", "utf8");
    const currentHomework = source.slice(source.indexOf("export async function getCurrentParticipantHomework"));
    expect(currentHomework.indexOf("if (!session.homework_assignment_revision_id) return null;")).toBeGreaterThan(-1);
    expect(currentHomework.indexOf("if (!session.homework_assignment_revision_id) return null;")).toBeLessThan(currentHomework.indexOf("loadParticipantHomework("));
  });

  for (const label of ["caseResult", "meetingsResult", "caseSessionResult", "homeworkStatusResult"] as const) {
    it(`logs ${label} without changing the user-facing error`, async () => {
      state.failed = label;
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      await expect(getCoupleWorkspaceData("partner-one")).rejects.toThrow("Couple Workspace is unavailable");
      expect(errorSpy).toHaveBeenCalledWith(`[Couple Workspace] Query failure: ${label}`, failure);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });
  }

  it("reads only the signed-in partner's progress from the Session's pinned Homework revision", async () => {
    const data = await getCoupleWorkspaceData("partner-one");
    expect(selection.homework).toBe("status");
    expect(selection.ownProgressFilter).toBe("assignment_revision_id:revision-id|profile_id:partner-one");
    expect(data?.homeworkRequired).toBe(true);
    expect(data?.homework).toEqual({ status: "in_progress" });
    expect(data?.homework?.status).not.toBe("submitted");
  });

  it("shows the latest uncompleted follow-up Meeting for the Couple", async () => {
    selection.meetings = [
      { case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-02T18:00:00.000Z", location: "Fremont", completed_at: "2027-01-02T19:00:00.000Z", cancelled_at: null, created_at: "2026-12-29T10:00:00.000Z" },
      { case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-05T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: null, created_at: "2026-12-31T10:00:00.000Z" },
    ];
    const data = await getCoupleWorkspaceData("partner-one");
    expect(data?.nextMeeting).toEqual({ startsAt: "2027-01-05T18:00:00.000Z", location: "Fremont" });
    expect(selection.meetingsColumns).toContain("cancelled_at");
  });

  it("shows the scheduled Initial Meeting until completed, then omits it as upcoming", async () => {
    selection.activeCaseSession = false;
    selection.meetings = [{ case_session_id: null, session_id: null, starts_at: "2027-01-02T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: null, created_at: "2026-12-29T10:00:00.000Z" }];
    expect((await getCoupleWorkspaceData("partner-one"))?.nextMeeting?.startsAt).toBe("2027-01-02T18:00:00.000Z");

    selection.meetings[0].completed_at = "2027-01-02T19:00:00.000Z";
    expect((await getCoupleWorkspaceData("partner-one"))?.nextMeeting).toBeNull();
  });

  it("hides a cancelled Initial Meeting from the upcoming header but retains its details for the current-session card", async () => {
    selection.activeCaseSession = false;
    selection.meetings = [{ case_session_id: null, session_id: null, starts_at: "2027-01-02T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: "2026-12-28T19:37:30.000Z", created_at: "2026-12-28T19:37:30.000Z" }];
    const data = await getCoupleWorkspaceData("partner-one");

    expect(data?.nextMeeting).toBeNull();
    expect(data?.initialMeeting).toEqual({ startsAt: "2027-01-02T18:00:00.000Z", location: "Fremont" });
  });

  it("chooses the nearest future meeting and ignores cancelled meetings even when they were created later", async () => {
    selection.meetings = [
      { case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-04T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: null, created_at: "2026-12-30T10:00:00.000Z" },
      { case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-02T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: "2026-12-28T19:37:30.000000Z", created_at: "2026-12-31T10:00:00.000Z" },
      { case_session_id: "case-session-id", session_id: "session-id", starts_at: "2027-01-03T18:00:00.000Z", location: "Fremont", completed_at: null, cancelled_at: null, created_at: "2026-12-29T10:00:00.000Z" },
    ];
    expect((await getCoupleWorkspaceData("partner-one"))?.nextMeeting?.startsAt).toBe("2027-01-03T18:00:00.000Z");
  });

  it("returns a Session overview without fetching Material blocks", async () => {
    const data = await getCoupleWorkspaceData("partner-one");
    expect(data?.caseId).toBe("case-id");
    expect(data?.currentSession).toEqual({ id: "session-id", caseSessionId: "case-session-id", number: 2, actualSequence: 1, title: "Connection" });
    expect(JSON.stringify(data)).not.toContain("case_session_material_blocks");
  });

  it("keeps the assigned team card compact and links its name to the existing authorized contact detail", async () => {
    getCounselingContactDetail.mockResolvedValue({ members: [
      { id: "adam", name: "Adam West", email: "adam@example.test", phone: "5105550101", photoUrl: "signed:adam.avif", pending: false },
      { id: "lynda", name: "Lynda Carter", email: "lynda@example.test", phone: null, photoUrl: null, pending: true },
    ] });
    const data = await getCoupleWorkspaceData("partner-one");
    expect(getCounselingContactDetail).not.toHaveBeenCalled();
    expect(data?.team.counselor).toEqual({ caseId: "case-id", id: "counselor-team", name: "Counselor Team" });
  });

  it("keeps the impersonated dashboard available when assessment reads lack a privileged table grant", async () => {
    state.impersonating = true;
    selection.assessmentError = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const data = await getCoupleWorkspaceData("partner-one");

    expect(data?.assessments).toEqual([]);
    expect(data?.assessmentsUnavailable).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith("[Couple Assessments] Query failure: participant assignments", "code=42501", "message=policy failure");
    errorSpy.mockRestore();
  });

  it("does not convert an ordinary Couple assessment authorization failure into an empty dashboard", async () => {
    selection.assessmentError = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getCoupleWorkspaceData("partner-one")).rejects.toThrow("Assessment authorization failed.");
    expect(errorSpy).toHaveBeenCalledWith("[Couple Assessments] Query failure: participant assignments", "code=42501", "message=policy failure");
    errorSpy.mockRestore();
  });
});
