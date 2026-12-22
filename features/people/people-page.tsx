import { Info, Users } from "lucide-react";
import { homeworkCompletionLabel, assessmentCompletionLabel } from "./oversight-summary";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ClearableSearchInput } from "@/components/ui/clearable-search-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedNavigation, segmentedNavigationItemClassName } from "@/components/ui/segmented-navigation";
import { CASE_STATUSES } from "@/lib/counseling/domain";

import { PeopleTeamsRealtime } from "./people-teams-realtime";
import type { CoupleListStatus, DashboardCoupleFilter, PeopleFilter, PeopleRecord } from "./types";
import { peopleListDetailHref, peopleListHref } from "./breadcrumbs";
import { CampusFilter, type PeopleCampusOption } from "./campus-filter";

import { PageContainer } from "@/components/layout/page-container";
import { layoutSpacing } from "@/components/layout/spacing";

const labels: Record<PeopleFilter, string> = { all: "All", inactive: "Inactive", couples: "Couples", coaches: "Coaches", counselors: "Counselors", admins: "Admins", campus_leads: "Campus Leads", authors: "Authors" };
const caseStatusLabels: Record<string, string> = { requested: "Requested", assessment: "Assessment", interviewed: "Interviewed", matched: "Matched", active: "Active", pending_final: "Pending final", finished: "Completed", referred: "Referred", inactive: "Closed — Incomplete" };
const dashboardStageLabels: Record<string, string> = { onboarding: "Onboarding", awaiting_assignment: "Awaiting Assignment", counseling: "Counseling", completed: "Completed", referred: "Referred", closed_incomplete: "Closed — Incomplete" };

function roleLabel(role: string) { return role.replace("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function dateLabel(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date); }
function cell(value: string | null) { return value ?? "—"; }

function CouplePhotos({ record }: { record: PeopleRecord }) {
  const photos = record.couplePartners?.filter((partner) => partner.photoUrl) ?? [];
  return photos.length ? <span aria-label={`${record.name} profile photos`} className="flex shrink-0 -space-x-2">{photos.map((partner) => <Image key={partner.id} src={partner.photoUrl!} alt={`${partner.name} profile`} width={36} height={36} unoptimized className="size-9 rounded-full border-2 border-white object-cover" />)}</span> : null;
}

function Roles({ roles }: { roles: string[] }) { return <div className="flex flex-wrap gap-1">{roles.map((role) => <Badge key={role} className="bg-info-soft text-info-strong">{roleLabel(role)}</Badge>)}</div>; }

function TeamContacts({ record }: { record: PeopleRecord }) {
  if (!record.campusStaffMembers?.length) return null;
  return <ul className="mt-2 space-y-2 text-xs text-text-muted">{record.campusStaffMembers.map((member) => <li key={member.id} className="flex items-center gap-2">
    {member.photoUrl ? <Image src={member.photoUrl} alt={`${member.name} profile`} width={28} height={28} unoptimized className="size-7 rounded-full object-cover" /> : <span className="size-7 rounded-full bg-surface-muted" aria-hidden="true" />}
    <span>{member.name || "Pending member"}{member.email ? ` · ${member.email}` : ""}{member.phone ? ` · ${member.phone}` : ""} · {member.accountStatus}</span>
  </li>)}</ul>;
}

function OversightSummary({ record }: { record: PeopleRecord }) {
  const oversight = record.campusOversight;
  if (!oversight) return null;
  const meeting = oversight.meetingStartsAt ? `${oversight.meetingStatus ?? "Scheduled"} · ${dateLabel(oversight.meetingStartsAt)}` : "No meeting date";
  const homework = homeworkCompletionLabel(oversight.homework);
  const assessment = assessmentCompletionLabel(oversight.assessment);
  return <Popover>
    <PopoverTrigger asChild><button type="button" aria-label={`View Campus Oversight for ${record.name}`} className="grid size-9 place-items-center rounded-md text-text-muted transition hover:bg-surface-muted hover:text-brand-primary focus-visible:bg-sidebar-accent focus-visible:outline-none"><Info className="size-4" aria-hidden="true" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] p-4">
      <h3 className="font-heading text-sm font-bold text-text-primary">Campus Oversight</h3>
      <dl className="mt-3 grid gap-3 text-sm"><div><dt className="text-xs font-semibold text-text-muted">Stage</dt><dd className="mt-0.5 text-text-primary">{dashboardStageLabels[oversight.ministryStage] ?? oversight.ministryStage}</dd></div><div><dt className="text-xs font-semibold text-text-muted">Progress</dt><dd className="mt-0.5 text-text-primary">{oversight.sessionProgress}</dd></div>{oversight.outcome ? <div><dt className="text-xs font-semibold text-text-muted">Outcome</dt><dd className="mt-0.5 text-text-primary">{oversight.outcome}</dd></div> : null}<div><dt className="text-xs font-semibold text-text-muted">Meeting</dt><dd className="mt-0.5 text-text-primary">{meeting}</dd></div><div><dt className="text-xs font-semibold text-text-muted">Homework completion</dt><dd className="mt-0.5 text-text-primary">{homework}</dd></div><div><dt className="text-xs font-semibold text-text-muted">Assessment completion</dt><dd className="mt-0.5 text-text-primary">{assessment}</dd></div></dl>
    </PopoverContent>
  </Popover>;
}

function RecordActions({ record, returnTo }: { record: PeopleRecord; returnTo: string }) {
  return <div className="flex items-center justify-start gap-2"><Link href={peopleListDetailHref(record.id, returnTo)} className="rounded-sm py-1 text-sm font-medium text-brand-primary hover:underline">View</Link>{record.campusOversight ? <OversightSummary record={record} /> : null}</div>;
}

function RecordCard({ record, returnTo, showCouplePhotos }: { record: PeopleRecord; returnTo: string; showCouplePhotos: boolean }) {
  return <Card className="p-5">
    <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3">{showCouplePhotos ? <CouplePhotos record={record} /> : null}<div className="min-w-0"><p className="font-heading font-bold text-text-primary">{record.name}</p><p className="mt-1 text-xs text-text-muted">{labels[record.type]}</p></div></div><RecordActions record={record} returnTo={returnTo} /></div>
    <div className="mt-4"><Roles roles={record.roles} /></div>
    <TeamContacts record={record} />
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm"><div><dt className="text-xs text-text-muted">Campus</dt><dd className="mt-1 text-text-primary">{cell(record.campus)}</dd></div><div><dt className="text-xs text-text-muted">Status</dt><dd className="mt-1 text-text-primary">{cell(record.status)}</dd></div><div className="col-span-2"><dt className="text-xs text-text-muted">Assigned to</dt><dd className="mt-1 text-text-primary">{cell(record.assignedTo)}</dd></div></dl>
  </Card>;
}

export function PeoplePage({ records, filter, search, returnTo, caseListStatus = null, dashboardFilter, error, inviteAction, isAdmin = false, campusIds = [], campusScope = false, campusOversightList = false, campusStage, campusSession, availability = false, campuses = [], selectedCampusId = null }: { records: PeopleRecord[]; filter: PeopleFilter; search: string; returnTo: string; caseListStatus?: CoupleListStatus | null; dashboardFilter?: DashboardCoupleFilter; error?: "unauthorized" | "unavailable"; inviteAction?: ReactNode; isAdmin?: boolean; campusIds?: string[]; campusScope?: boolean; campusOversightList?: boolean; campusStage?: string; campusSession?: string; availability?: boolean; campuses?: PeopleCampusOption[]; selectedCampusId?: string | null }) {
  const isDashboardList = Boolean(dashboardFilter?.stage || dashboardFilter?.session || campusOversightList);
  const isFilteredCoupleList = caseListStatus !== null || isDashboardList;
  const filterTitle = dashboardFilter?.stage ? dashboardStageLabels[dashboardFilter.stage] ?? "Workflow" : dashboardFilter?.session === "initial" ? "Initial Meeting" : dashboardFilter?.session ? "Counseling Session" : null;
  const noResults = Boolean(search) || filter !== "all" || isFilteredCoupleList;
  const showCampusFilter = campuses.length > 0;
  const href = (status?: string | null) => peopleListHref("couples", search, status, undefined, selectedCampusId);

  return <PageContainer id="people" width="wide">
    <PeopleTeamsRealtime adminList={isAdmin} teamIds={records.filter((record) => record.type === "coaches" || record.type === "counselors" || record.type === "campus_leads").map(({ id }) => id)} campusIds={campusScope ? campusIds : []} />
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{campusScope ? "Campus-wide oversight" : "Admin workspace"}</p><h1 className="font-heading mt-1 text-2xl font-bold text-text-primary">{isFilteredCoupleList ? "Couples" : "People & Teams"}</h1><p className="mt-2 text-sm text-text-muted">{availability ? `Across your assigned campuses: active ${filter === "coaches" ? "Coach" : "Counselor"} Teams accepting new Couples with no active assignments.` : campusScope ? `Across your assigned campuses${filter === "coaches" ? ": Coach Teams and pending invitations." : filter === "counselors" ? ": Counselor Teams and pending invitations." : ": current Cases and their read-only ministry progression."}` : filterTitle ? `Current Couple records in ${filterTitle}.` : caseListStatus ? "Current Couple records by assignment and Case status." : "People, operational teams, roles, and active counseling context."}</p></div>{isFilteredCoupleList ? <Link href="/dashboard" className="text-sm font-semibold text-brand-primary hover:underline">Back to Dashboard</Link> : inviteAction}</div>
    <Card className={`${layoutSpacing.majorSection} ${layoutSpacing.summaryCardPadding}`}>
      <form action="/people" className="flex flex-col gap-4 sm:flex-row"><input type="hidden" name="filter" value={filter} />{selectedCampusId ? <input type="hidden" name="campusId" value={selectedCampusId} /> : null}{availability ? <input type="hidden" name="availability" value="available" /> : null}{caseListStatus ? <input type="hidden" name="caseStatus" value={caseListStatus} /> : null}{dashboardFilter?.stage ? <input type="hidden" name="workflowStage" value={dashboardFilter.stage} /> : null}{dashboardFilter?.session ? <input type="hidden" name="workflowSession" value={dashboardFilter.session} /> : null}{campusStage ? <input type="hidden" name="campusStage" value={campusStage} /> : null}{campusSession ? <input type="hidden" name="campusSession" value={campusSession} /> : null}<ClearableSearchInput label={isFilteredCoupleList ? "Search Couples" : "Search people and teams"} initialValue={search} placeholder={isFilteredCoupleList ? "Search Couple names" : "Search names, teams, email, or campus"} showIcon /><button className="h-11 rounded-md bg-brand-primary px-4 text-sm font-bold text-white">Search</button></form>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">{caseListStatus ? <SegmentedNavigation label="Couple status filters">{[<a key="unassigned" href={href("unassigned")} aria-current={caseListStatus === "unassigned" ? "page" : undefined} className={segmentedNavigationItemClassName(caseListStatus === "unassigned")}>Unassigned</a>, ...CASE_STATUSES.map((status) => <a key={status} href={href(status)} aria-current={caseListStatus === status ? "page" : undefined} className={segmentedNavigationItemClassName(status === caseListStatus)}>{caseStatusLabels[status]}</a>)]}</SegmentedNavigation> : !isDashboardList ? <SegmentedNavigation label="People filters">{(Object.keys(labels) as PeopleFilter[]).map((item) => <a key={item} href={peopleListHref(item, search, null, undefined, selectedCampusId)} aria-current={item === filter ? "page" : undefined} className={segmentedNavigationItemClassName(item === filter)}>{labels[item]}</a>)}</SegmentedNavigation> : <span />}{showCampusFilter ? <CampusFilter campuses={campuses} selectedCampusId={selectedCampusId} /> : null}</div>
    </Card>
    {error ? <Card className="mt-7 p-8 text-center"><Users className="mx-auto size-8 text-text-muted" aria-hidden="true" /><h2 className="font-heading mt-4 text-lg font-bold text-text-primary">{error === "unauthorized" ? "Admin access is required" : "People & Teams is temporarily unavailable"}</h2><p className="mt-2 text-sm text-text-muted">{error === "unauthorized" ? "Sign in with an Admin or Super Admin account to view this workspace." : "Please try again shortly. No database details have been exposed."}</p></Card> : records.length === 0 ? <Card className="mt-7 p-8 text-center"><Users className="mx-auto size-8 text-text-muted" aria-hidden="true" /><h2 className="font-heading mt-4 text-lg font-bold text-text-primary">{isFilteredCoupleList ? "No matching Couples" : noResults ? "No matching people or teams" : "No people or teams yet"}</h2><p className="mt-2 text-sm text-text-muted">{isFilteredCoupleList ? "There are no active Couple records for this filter." : noResults ? "Adjust the search or filter to see other records." : "Records will appear here when they are added to the counseling workspace."}</p></Card> : <>
      <div className={`${layoutSpacing.majorSection} grid ${layoutSpacing.comparableCardGap} lg:hidden`}>{records.map((record) => <RecordCard key={`${record.type}-${record.id}`} record={{ ...record, campusStaffMembers: [] }} returnTo={returnTo} showCouplePhotos={isFilteredCoupleList} />)}</div>
      <Card className={`${layoutSpacing.majorSection} hidden overflow-hidden lg:block`}><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-surface-muted text-xs text-text-muted"><tr>{["Name / Team", "Type", "Roles", "Campus", "Status", "Assigned To", "Last Updated", "Actions"].map((heading) => <th key={heading} className="whitespace-nowrap px-5 py-3 font-medium">{heading}</th>)}</tr></thead><tbody className="divide-y divide-border">{records.map((record) => <tr key={`${record.type}-${record.id}`}><td className="px-5 py-4 font-heading font-bold text-text-primary"><span className="flex items-center gap-3">{isFilteredCoupleList ? <CouplePhotos record={record} /> : null}{record.name}</span></td><td className="px-5 py-4 capitalize text-text-muted">{labels[record.type]}</td><td className="px-5 py-4"><Roles roles={record.roles} /></td><td className="px-5 py-4 text-text-muted">{cell(record.campus)}</td><td className="px-5 py-4 text-text-muted">{cell(record.status)}</td><td className="px-5 py-4 text-text-muted">{cell(record.assignedTo)}</td><td className="px-5 py-4 whitespace-nowrap text-text-muted">{record.updatedAt ? dateLabel(record.updatedAt) : "—"}</td><td className="px-5 py-4 align-middle"><RecordActions record={record} returnTo={returnTo} /></td></tr>)}</tbody></table></div></Card>
    </>}
  </PageContainer>;
}
