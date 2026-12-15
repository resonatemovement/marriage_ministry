import { describe, expect, it } from "vitest";

import { peopleDetailGroupSelection, peopleGroupSelection, peopleProfileSelection } from "./selections";
import { intakeGenderForInvitation } from "./intake-gender";
import { coupleDisplayName, groupedRoleNames, intakeCoupleDisplayName, matchesCoupleListStatus, matchesPeopleFilter, normalizeCoupleListStatus, normalizePeopleFilter, operationalTeamDisplayName, type PeopleRecord } from "./types";

describe("People query selections", () => {
  it("uses the profile-role foreign key rather than an ambiguous embedded relationship", () => {
    const profileRolesRelationship = "profile_roles!profile_roles_profile_id_fkey(role)";

    expect(peopleGroupSelection).toContain(profileRolesRelationship);
    expect(peopleProfileSelection).toContain(profileRolesRelationship);
  });

  it("selects Intake email for internal pending-invitation gender matching", () => {
    const intakePeople = "intake_request_people(person_position,first_name,last_name,email,gender)";

    expect(peopleGroupSelection).toContain(intakePeople);
    expect(peopleDetailGroupSelection).toContain(intakePeople);
  });
});

describe("People filters", () => {
  const records: PeopleRecord[] = [
    { id: "couple", name: "Couple", type: "couples", roles: [], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "couple" },
    { id: "coach", name: "Coach", type: "coaches", roles: [], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "coach" },
    { id: "counselor", name: "Counselor", type: "counselors", roles: [], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "counselor" },
    { id: "campus-lead", name: "Campus Lead Team", type: "campus_leads", roles: ["campus_lead"], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "campus lead" },
    { id: "admin", name: "Admin", type: "admins", roles: ["admin"], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "admin" },
    { id: "author", name: "Author", type: "authors", roles: ["author"], campus: null, status: null, assignedTo: null, updatedAt: "2026-01-01", searchText: "author" },
  ];

  it.each([
    ["all", ["couple", "coach", "counselor", "campus-lead", "admin", "author"]],
    ["couples", ["couple"]],
    ["coaches", ["coach"]],
    ["counselors", ["counselor"]],
    ["campus_leads", ["campus-lead"]],
    ["admins", ["admin"]],
    ["authors", ["author"]],
  ] as const)("filters %s by canonical record type", (filter, expectedIds) => {
    expect(records.filter((record) => matchesPeopleFilter(record, filter)).map((record) => record.id)).toEqual(expectedIds);
  });

  it("normalizes unsupported filter values to All", () => {
    expect(normalizePeopleFilter("teams")).toBe("all");
    expect(normalizePeopleFilter(undefined)).toBe("all");
  });

  it("normalizes only supported Couple status filters", () => {
    expect(normalizeCoupleListStatus("active")).toBe("active");
    expect(normalizeCoupleListStatus("unassigned")).toBe("unassigned");
    expect(normalizeCoupleListStatus("all")).toBeNull();
  });

  it("uses current Case status and active Counselor-of-record state for filtered Couples", () => {
    const couple = { type: "couples" as const, active: true, caseStatus: "interviewed" as const, unassigned: true };
    expect(matchesCoupleListStatus(couple, "unassigned")).toBe(true);
    expect(matchesCoupleListStatus(couple, "interviewed")).toBe(true);
    expect(matchesCoupleListStatus(couple, "active")).toBe(false);
    expect(matchesCoupleListStatus({ ...couple, active: false }, "interviewed")).toBe(false);
    expect(matchesCoupleListStatus({ ...couple, type: "coaches" }, "unassigned")).toBe(false);
    expect(matchesCoupleListStatus({ ...couple, caseStatus: null }, "unassigned")).toBe(true);
  });
});

describe("Couple display names", () => {
  it("uses both pending invitation names", () => {
    expect(coupleDisplayName("Pending Couple invitation", [], [
      { firstName: "John", lastName: "Walker", email: "john@example.com" },
      { firstName: "Lindsey", lastName: "Walker", email: "lindsey@example.com" },
    ])).toBe("John Walker & Lindsey Walker");
  });

  it("combines an onboarded profile with a pending invitation", () => {
    expect(coupleDisplayName("Pending Couple invitation", [
      { firstName: "John", lastName: "Walker", email: "john@example.com" },
    ], [
      { firstName: "Lindsey", lastName: "Walker", email: "lindsey@example.com" },
    ])).toBe("John Walker & Lindsey Walker");
  });

  it("uses authoritative intake gender when ordering an invited partner", () => {
    expect(coupleDisplayName("Pending Couple invitation", [
      { firstName: "Casey", lastName: "Walker", email: "casey@example.com", gender: "female" },
    ], [
      { firstName: "Jordan", lastName: "Walker", email: "jordan@example.com", gender: "male" },
    ])).toBe("Jordan Walker & Casey Walker");
  });

  it("keeps a male active member before a female pending invitation", () => {
    const pendingGender = intakeGenderForInvitation("ann@example.test", [
      { email: "ANN@example.test", gender: "female" },
    ]);
    expect(coupleDisplayName("Couple", [
      { firstName: "James", lastName: "Bond", email: "james@example.test", gender: "male" },
    ], [
      { firstName: "Ann", lastName: "Johnson", email: "ann@example.test", gender: pendingGender },
    ])).toBe("James Bond & Ann Johnson");
  });

  it("orders a male pending invitation before a female active member", () => {
    const pendingGender = intakeGenderForInvitation("james@example.test", [
      { email: "james@example.test", gender: "male" },
    ]);
    expect(coupleDisplayName("Couple", [
      { firstName: "Ann", lastName: "Johnson", email: "ann@example.test", gender: "female" },
    ], [
      { firstName: "James", lastName: "Bond", email: "james@example.test", gender: pendingGender },
    ])).toBe("James Bond & Ann Johnson");
  });

  it("preserves stable fallback when an invitation email has no Intake gender match", () => {
    const pendingGender = intakeGenderForInvitation("pending@example.test", [
      { email: "different@example.test", gender: "male" },
    ]);
    expect(pendingGender).toBeUndefined();
    expect(coupleDisplayName("Couple", [
      { firstName: "First", lastName: "Partner", gender: null },
    ], [
      { firstName: "Second", lastName: "Partner", gender: pendingGender },
    ])).toBe("First Partner & Second Partner");
  });

  it("does not include partner email addresses in Couple display names", () => {
    expect(coupleDisplayName("Couple", [
      { firstName: "James", lastName: "Bond", email: "private@example.test", gender: "male" },
    ], [
      { firstName: "Ann", lastName: "Johnson", email: "also-private@example.test", gender: "female" },
    ])).toBe("James Bond & Ann Johnson");
  });

  it("prefers full profile names and avoids duplicate members", () => {
    expect(coupleDisplayName("Pending Couple invitation", [
      { firstName: "John", lastName: "Walker", email: "john@example.com" },
      { firstName: "Lindsey", lastName: "Walker", email: "lindsey@example.com" },
    ], [{ firstName: "John", lastName: "Walker", email: "john@example.com" }])).toBe("John Walker & Lindsey Walker");
  });

  it("falls back when no usable names exist", () => {
    expect(coupleDisplayName("Pending Couple invitation", [], [])).toBe("Pending Couple invitation");
    expect(coupleDisplayName("Walker Couple", [], [])).toBe("Walker Couple");
  });

  it("keeps canonical members primary over an Intake fallback", () => {
    expect(coupleDisplayName("Pending Couple invitation", [{ firstName: "Current", lastName: "Partner", email: "current@example.test" }], [], "Jacob Mitchel & Janice Price")).toBe("Current Partner");
  });

  it("uses submitted Intake names only when member names are unavailable", () => {
    const intakeName = intakeCoupleDisplayName([{ firstName: "Janice", lastName: "Price", position: "partner" }, { firstName: "Jacob", lastName: "Mitchel", position: "requester" }]);
    expect(coupleDisplayName("Pending Couple invitation", [], [], intakeName)).toBe("Jacob Mitchel & Janice Price");
  });

  it("prefers current partner names over a stale saved Couple label", () => {
    const profiles = [{ firstName: "Jordan", lastName: "Lee", email: "jordan@example.test" }, { firstName: "Casey", lastName: "Lee", email: "casey@example.test" }];
    expect(coupleDisplayName(" Adam Butcher & Anna Chens ", profiles, [])).toBe("Jordan Lee & Casey Lee");
    expect(coupleDisplayName("Jordan Lee & Casey Lee", profiles, [])).toBe("Jordan Lee & Casey Lee");
  });

  it("returns partner-derived names after a Couple override is cleared", () => {
    const profiles = [{ firstName: "Jordan", lastName: "Lee", email: "jordan@example.test" }, { firstName: "Casey", lastName: "Lee", email: "casey@example.test" }];
    expect(coupleDisplayName(null, profiles, [])).toBe("Jordan Lee & Casey Lee");
  });

  it("orders current profile names male-first instead of trusting a stale Couple label", () => {
    expect(coupleDisplayName("Adam Butcher & Anna Chens", [
      { firstName: "Ellen", lastName: "Parker", email: "ellen@example.test", gender: "female" },
      { firstName: "Matt", lastName: "Murdock", email: "matt@example.test", gender: "male" },
    ], [])).toBe("Matt Murdock & Ellen Parker");
  });
});

describe("Grouped People roles", () => {
  it("uses pending invitation roles for a fully pending group", () => {
    expect(groupedRoleNames([], [{ intended_role: "couple" }, { intended_role: "couple" }])).toEqual(["couple"]);
  });

  it("keeps established group roles", () => {
    expect(groupedRoleNames([{ profile_roles: [{ role: "couple" }] }, { profile_roles: [{ role: "couple" }] }], [])).toEqual(["couple"]);
  });

  it("merges mixed sources and deduplicates roles", () => {
    expect(groupedRoleNames([{ profile_roles: [{ role: "couple" }] }], [{ intended_role: "couple" }])).toEqual(["couple"]);
  });

  it.each([["coach"], ["counselor"]] as const)("supports pending %s teams", (role) => {
    expect(groupedRoleNames([], [{ intended_role: role }, { intended_role: role }])).toEqual([role]);
  });
});

describe("operational team display names", () => {
  it.each([
    ["campus_lead_team", "Pending Campus Lead Invitation"],
    ["coach_team", "Pending Coach Invitation"],
    ["counselor_team", "Pending Counselor Invitation"],
  ] as const)("uses a type-specific fallback for an empty %s", (group_type, expected) => {
    expect(operationalTeamDisplayName({ group_type, name: "Stale Pending Invitation" })).toBe(expected);
  });

  it("combines a current member name with the pending second member", () => {
    expect(operationalTeamDisplayName({
      group_type: "campus_lead_team",
      group_members: [{ ended_at: null, profile: { first_name: "Berry", last_name: "Alan", email: "berry@example.test" } }],
    })).toBe("Berry Alan & Pending Member");
  });

  it("uses known invitation names before registration and keeps source order", () => {
    expect(operationalTeamDisplayName({
      group_type: "campus_lead_team",
      invitations: [
        { status: "pending", first_name: "Berry", last_name: "Alan", email: "berry@example.test" },
        { status: "pending", first_name: "Iris", last_name: "West", email: "iris@example.test" },
      ],
    })).toBe("Berry Alan & Iris West");
  });

  it("prefers registered member names, ignores ended members and non-pending invitations", () => {
    expect(operationalTeamDisplayName({
      group_type: "coach_team",
      group_members: [
        { ended_at: null, profile: { first_name: "Berry", last_name: "Alan", email: "berry@example.test" } },
        { ended_at: "2026-01-01", profile: { first_name: "Former", last_name: "Member", email: "former@example.test" } },
      ],
      invitations: [
        { status: "pending", first_name: "Iris", last_name: "West", email: "iris@example.test" },
        { status: "revoked", first_name: "Old", last_name: "Invite", email: "old@example.test" },
      ],
    })).toBe("Berry Alan & Iris West");
  });

  it("uses changed profile names immediately and does not duplicate the matching invitation", () => {
    expect(operationalTeamDisplayName({
      group_type: "counselor_team",
      group_members: [{ ended_at: null, profile: { first_name: "Iris", last_name: "Newname", email: "iris@example.test" } }],
      invitations: [{ status: "pending", first_name: "Iris", last_name: "West", email: "iris@example.test" }],
    })).toBe("Iris Newname & Pending Member");
  });
});
