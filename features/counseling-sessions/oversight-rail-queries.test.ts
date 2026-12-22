import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  progress: vi.fn(async (teamId: string) => [{ teamId, caseId: `${teamId}-case` }]),
  counselors: vi.fn(async (teamId: string) => [{ id: `${teamId}-counselor`, name: "Counselor Team", campus: "Oakland" }]),
}));
vi.mock("server-only", () => ({}));
vi.mock("./oversight-queries", () => ({ getCounselingOversightProgress: mocks.progress, getOversightCounselorTeams: mocks.counselors }));

import { getCampusLeadCoachNodes, getCoachCounselorNodes, getOversightCounselorNodes } from "./oversight-rail-queries";

describe("workspace hierarchy progress loaders", () => {
  beforeEach(() => { mocks.progress.mockClear(); mocks.counselors.mockClear(); });

  it("loads Coach rail Counselor teams without adding subordinate Couples to the direct Sessions list", async () => {
    const nodes = await getCoachCounselorNodes([{ id: "counselor", name: "Counselors", campus: null }]);
    expect(nodes[0]).toMatchObject({ id: "counselor", href: "/workspace/counselors/counselor", cases: [{ caseId: "counselor-case" }], children: [] });
  });

  it("uses the existing People destination for counselor details under team management", async () => {
    const nodes = await getOversightCounselorNodes("coach", "people");
    expect(nodes[0]?.href).toBe("/people/coach-counselor");
  });

  it("keeps Campus Lead Coach-to-Counselor drill-down compact even with no active cases", async () => {
    mocks.progress.mockResolvedValue([]);
    const nodes = await getCampusLeadCoachNodes([{
      team_id: "coach-1",
      team_type: "coach_team",
      campus_id: "oakland-id",
      campus_name: "Oakland",
      team_name: "Legacy name",
      active_member_count: 2,
      active_members: [
        { profile_id: "adam", member_position: 1, first_name: "Adam", last_name: "West", email: "adam@example.test", phone: "5105550101", photo_path: "adam.avif", photo_url: "signed:adam.avif", account_status: "active", onboarding_completed_at: null },
        { profile_id: "lynda", member_position: 2, first_name: "Lynda", last_name: "Carter", email: null, phone: null, photo_path: null, account_status: "active", onboarding_completed_at: null },
      ],
      pending_invitations: [],
    }]);
    expect(nodes[0]).toMatchObject({ id: "coach-1", name: "Adam West & Lynda Carter", campus: "Oakland", href: "/workspace/coaches/coach-1", cases: [], children: [{ id: "coach-1-counselor", href: "/people/coach-1-counselor", cases: [] }] });
    expect(nodes[0]).not.toHaveProperty("members");
    expect(nodes[0].children[0]).not.toHaveProperty("members");
    expect(mocks.progress).toHaveBeenCalledWith("coach-1");
    expect(mocks.counselors).toHaveBeenCalledWith("coach-1");
  });
});
