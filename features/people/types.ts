import type { CaseStatus } from "@/lib/counseling/domain";
import { CASE_STATUSES } from "@/lib/counseling/domain";
import type { MinistryProgressionStage } from "@/lib/counseling/progression";
import { orderCouplePartners, type PartnerGender } from "./partner-order";
import { orderStaffMembers } from "./team-member-order";

export const peopleFilters = ["all", "inactive", "couples", "coaches", "counselors", "admins", "campus_leads", "authors"] as const;
export type PeopleFilter = (typeof peopleFilters)[number];
export type PeopleRecordType = Exclude<PeopleFilter, "all" | "inactive">;
export type CoupleListStatus = CaseStatus | "unassigned";
export type DashboardCoupleStage = Exclude<MinistryProgressionStage, "intake">;
export type DashboardCoupleFilter = { stage?: string; session?: string };

const peopleFilterRecordType = {
  couples: "couples",
  coaches: "coaches",
  counselors: "counselors",
  admins: "admins",
  campus_leads: "campus_leads",
  authors: "authors",
} as const satisfies Record<PeopleRecordType, PeopleRecordType>;

export function normalizePeopleFilter(value: string | undefined): PeopleFilter {
  return peopleFilters.includes(value as PeopleFilter) ? value as PeopleFilter : "all";
}

export function normalizeCoupleListStatus(value: string | undefined): CoupleListStatus | null {
  if (value === "unassigned" || CASE_STATUSES.includes(value as CaseStatus)) return value as CoupleListStatus;
  return null;
}

export function matchesCoupleListStatus(record: Pick<PeopleRecord, "type" | "active" | "caseStatus" | "unassigned">, status: CoupleListStatus) {
  if (record.type !== "couples" || record.active !== true) return false;
  return status === "unassigned" ? record.unassigned === true : record.caseStatus === status;
}

export function matchesPeopleFilter(record: Pick<PeopleRecord, "type" | "inactive">, filter: PeopleFilter) {
  if (filter === "inactive") return record.inactive === true;
  if (filter === "all") return !record.inactive;
  return record.type === peopleFilterRecordType[filter];
}

type RoleSource = { profile_roles?: unknown };
type InvitationRoleSource = { intended_role?: unknown };

/** Merges established profile roles with authoritative roles on pending invitations. */
export function groupedRoleNames(members: readonly RoleSource[], invitations: readonly InvitationRoleSource[]) {
  return [...new Set([
    ...members.flatMap((member) => Array.isArray(member.profile_roles) ? member.profile_roles : []).flatMap((role) => typeof role === "object" && role !== null && "role" in role && typeof role.role === "string" ? [role.role] : []),
    ...invitations.flatMap((invitation) => typeof invitation.intended_role === "string" ? [invitation.intended_role] : []),
  ])];
}

type PersonName = { firstName: string | null; lastName: string | null; email?: string | null; gender?: PartnerGender };
type IntakePersonName = PersonName & { position?: string | null };

export function intakeCoupleDisplayName(people: readonly IntakePersonName[]) {
  const ordered = orderCouplePartners([...people].sort((left, right) => (left.position === "requester" ? -1 : 0) - (right.position === "requester" ? -1 : 0)));
  const names = ordered.map((person) => [person.firstName, person.lastName].filter(Boolean).join(" ").trim()).filter(Boolean);
  return names.length ? names.slice(0, 2).join(" & ") : null;
}

/** Resolves Couple rows from their individual profile/invitation names. */
export function coupleDisplayName(groupName: string | null, profiles: readonly PersonName[], invitations: readonly PersonName[], intakeFallback: string | null = null) {
  const seen = new Set<string>();
  const people = orderCouplePartners([...profiles, ...invitations]);
  const names = people.flatMap((person) => {
    const name = [person.firstName, person.lastName].filter(Boolean).join(" ").trim();
    if (!name) return [];
    const key = person.email?.trim().toLowerCase() || name.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [name];
  });
  const derivedName = names.length ? names.slice(0, 2).join(" & ") : null;
  const savedGroupName = groupName?.trim() || null;
  return derivedName || intakeFallback || savedGroupName || "Pending Couple invitation";
}

type TeamDisplayPerson = { id?: unknown; first_name?: unknown; last_name?: unknown; email?: unknown };
type TeamDisplayMember = { ended_at?: unknown; member_position?: unknown; profile?: TeamDisplayPerson | null };
type TeamDisplayInvitation = { id?: unknown; invitation_id?: unknown; member_position?: unknown; first_name?: unknown; last_name?: unknown; email?: unknown; status?: unknown };
type TeamDisplaySource = { group_type?: unknown; group_members?: unknown; invitations?: unknown; name?: unknown };

/** Resolves operational team labels from current members and pending invitations, not the stale groups.name snapshot. */
export function operationalTeamDisplayName(group: TeamDisplaySource, options: { includePendingMember?: boolean } = {}): string | null {
  const label = group.group_type === "campus_lead_team" ? "Campus Lead"
    : group.group_type === "coach_team" ? "Coach"
      : group.group_type === "counselor_team" ? "Counselor" : null;
  if (!label) return null;

  const memberships = Array.isArray(group.group_members) ? group.group_members as TeamDisplayMember[] : [];
  const invitations = Array.isArray(group.invitations) ? group.invitations as TeamDisplayInvitation[] : [];
  const people = orderStaffMembers([
    ...memberships.filter((membership) => membership.ended_at === null && membership.profile).map((membership) => ({ ...membership.profile!, member_position: typeof membership.member_position === "number" ? membership.member_position : null, id: typeof membership.profile!.id === "string" ? membership.profile!.id : undefined })),
    ...invitations.filter((invitation) => invitation.status === "pending").map((invitation) => ({ ...invitation, member_position: typeof invitation.member_position === "number" ? invitation.member_position : null, id: typeof invitation.id === "string" ? invitation.id : typeof invitation.invitation_id === "string" ? invitation.invitation_id : undefined })),
  ]);
  const seen = new Set<string>();
  const names = people.flatMap((person) => {
    const firstName = typeof person.first_name === "string" ? person.first_name.trim() : "";
    const lastName = typeof person.last_name === "string" ? person.last_name.trim() : "";
    const name = [firstName, lastName].filter(Boolean).join(" ");
    if (!name) return [];
    const email = typeof person.email === "string" ? person.email.trim().toLowerCase() : "";
    const key = email || name.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ firstName, lastName, name }];
  }).slice(0, 2);

  if (names.length === 2) {
    const [first, second] = names;
    if (first.firstName && second.firstName && first.lastName && first.lastName.toLowerCase() === second.lastName.toLowerCase()) {
      return `${first.firstName} & ${second.firstName} ${first.lastName}`;
    }
    return names.map(({ name }) => name).join(" & ");
  }
  if (names.length === 1) return options.includePendingMember === false ? names[0].name : `${names[0].name} & Pending Member`;
  return `Pending ${label} Invitation`;
}

export interface PeopleRecord {
  id: string;
  name: string;
  type: PeopleRecordType;
  roles: string[];
  campus: string | null;
  campusId?: string | null;
  campusIds?: string[];
  status: CaseStatus | string | null;
  assignedTo: string | null;
  updatedAt: string;
  searchText: string;
  inactive?: boolean;
  caseStatus?: CaseStatus | null;
  unassigned?: boolean;
  active?: boolean;
  couplePartners?: { id: string; name: string; photoUrl: string | null }[];
  dashboardStage?: DashboardCoupleStage | null;
  currentSessionId?: string | null;
  campusStaffMembers?: { id: string; name: string; email: string | null; phone: string | null; photoUrl: string | null; accountStatus: string }[];
  campusOversight?: { ministryStage: string; sessionProgress: string; outcome: string | null; meetingStatus: string | null; meetingStartsAt: string | null; homework: { assigned: boolean; submitted: number; participants: number }; assessment: { assigned: number; submitted: number } };
}
