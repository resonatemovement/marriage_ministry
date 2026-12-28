import { describe, expect, it } from "vitest";
import { operationalTeamDisplayName, coupleDisplayName } from "./types";
import { orderStaffMembers } from "./team-member-order";

const invite = (id: string, first_name: string, member_position: number) => ({ id, first_name, last_name: "Rogers", email: `${first_name.toLowerCase()}@example.test`, status: "pending", member_position });
const membership = (id: string, first_name: string, member_position: number) => ({ ended_at: null, member_position, profile: { id, first_name, last_name: "Rogers", email: `${first_name.toLowerCase()}@example.test` } });

describe.each(["campus_lead_team", "coach_team", "counselor_team"] as const)("%s persisted member order", (group_type) => {
  it("survives registration, renamed members, and invitation resend metadata", () => {
    const pending = { group_type, group_members: [], invitations: [invite("peggy", "Peggy", 2), invite("steve", "Steve", 1)] };
    expect(operationalTeamDisplayName(pending)).toBe("Steve & Peggy Rogers");
    const partiallyRegistered = { group_type, group_members: [membership("peggy", "Peggy", 2)], invitations: [{ ...invite("steve", "Steve", 1), last_sent_at: "2026-12-18" }] };
    expect(operationalTeamDisplayName(partiallyRegistered)).toBe("Steve & Peggy Rogers");
    const complete = { group_type, group_members: [membership("peggy", "Peggy", 2), membership("steve", "Steven", 1)], invitations: [] };
    expect(operationalTeamDisplayName(complete)).toBe("Steven & Peggy Rogers");
    expect(orderStaffMembers([{ id: "peggy", member_position: 2 }, { id: "steve", member_position: 1 }]).map(({ id }) => id)).toEqual(["steve", "peggy"]);
  });
});

it("compacts same-surname team labels while retaining distinct-surname labels and invitation identity data", () => {
  const sameSurname = {
    group_type: "coach_team",
    group_members: [membership("steve", "Steve", 1), membership("peggy", "Peggy", 2)],
  };
  const differentSurnames = {
    group_type: "coach_team",
    group_members: [
      { ended_at: null, member_position: 1, profile: { first_name: "Adam", last_name: "West", email: "adam@example.test" } },
      { ended_at: null, member_position: 2, profile: { first_name: "Lynda", last_name: "Carter", email: "lynda@example.test" } },
    ],
  };
  expect(operationalTeamDisplayName(sameSurname)).toBe("Steve & Peggy Rogers");
  expect(operationalTeamDisplayName(differentSurnames)).toBe("Adam West & Lynda Carter");
  expect(sameSurname.group_members.map(({ profile }) => `${profile.first_name} ${profile.last_name}`)).toEqual(["Steve Rogers", "Peggy Rogers"]);
});

it("supports an assigned-team name without a synthetic pending-member suffix", () => {
  const oneRegisteredCounselor = {
    group_type: "counselor_team",
    group_members: [membership("john", "John", 1)],
  };
  expect(operationalTeamDisplayName(oneRegisteredCounselor)).toBe("John Rogers & Pending Member");
  expect(operationalTeamDisplayName(oneRegisteredCounselor, { includePendingMember: false })).toBe("John Rogers");
});

it("keeps Couple male-first and female-second; identical or missing gender uses stable input order", () => {
  const female = { firstName: "Peggy", lastName: "Rogers", email: "peggy@example.test", gender: "female" as const };
  const male = { firstName: "Steve", lastName: "Rogers", email: "steve@example.test", gender: "male" as const };
  expect(coupleDisplayName(null, [female, male], [])).toBe("Steve Rogers & Peggy Rogers");
  expect(coupleDisplayName(null, [{ ...female, gender: null }, { ...male, gender: null }], [])).toBe("Peggy Rogers & Steve Rogers");
});
