import Link from "next/link";
import { PeopleBreadcrumbs, type PeopleBreadcrumb } from "@/features/people/breadcrumbs";
import { intakeDetailHref } from "./breadcrumbs";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SegmentedNavigation, segmentedNavigationItemClassName } from "@/components/ui/segmented-navigation";
import { orderCouplePartners } from "@/features/people/partner-order";

import { CONNECTION_LABEL, coupleDisplayName, formatIntakeDate, formatIntakePhone, INTAKE_STATUS_LABEL, intakeLabels, isIntakeStatusAvailableInView, isIntakeStatusFilterVisible, intakeViewHref, notProvided, REFERRAL_LABEL, RELATIONSHIP_LABEL, SUPPORT_LABEL, yesNo, type IntakeRequestView } from "./model";
import { IntakeStatusFilter } from "./status-filter";
import { ClearableSearchInput } from "@/components/ui/clearable-search-input";
import { IntakeStatusManager } from "./status-manager";
import { IntakeDetailsDialog } from "./intake-details-dialog";
import type { IntakePerson, IntakeRequestDetail, IntakeRequestSummary } from "./types";
import { EmailsInvitationsPanel } from "./emails-invitations-panel";
import type { IntakeCoupleInvitationStatus } from "./couple-invitation-data";
import type { IntakeEmailRecipient } from "./email-notification-data";

import { PageContainer } from "@/components/layout/page-container";
import { InternalNotesCard } from "./internal-notes-card";
import type { IntakeInternalNotePage } from "./internal-notes-model";

export function StatusBadge({ status }: { status: IntakeRequestSummary["status"] }) { const tone = status === "ready_to_invite" ? "bg-success-soft text-success-strong" : status === "closed" || status === "referred_elsewhere" ? "bg-surface-muted text-text-muted" : status === "under_review" ? "bg-info-soft text-info-strong" : "bg-warning-soft text-warning-strong"; return <Badge className={tone}>{INTAKE_STATUS_LABEL[status]}</Badge>; }
function date(value: string) { return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value)); }
function support(values: readonly string[]) { return intakeLabels(values, SUPPORT_LABEL); }
function connections(values: readonly string[]) { return intakeLabels(values, CONNECTION_LABEL); }

export function IntakeRequestQueue({ requests, search, status, view = "open", error, returnTo = "/intake-requests" }: { requests: IntakeRequestSummary[]; search?: string; status?: string; view?: IntakeRequestView; error: string | null; returnTo?: string }) {
  const views: { id: IntakeRequestView; label: string }[] = [{ id: "open", label: "Open Requests" }, { id: "added", label: "Added" }, { id: "all", label: "All" }];
  const empty = view === "open" ? "No open intake requests." : view === "added" ? "No added couples yet." : "No Intake Requests found";
  const viewUrl = (next: IntakeRequestView) => intakeViewHref(next, search, status);
  const validStatus = status && isIntakeStatusAvailableInView(status, view) ? status : undefined;
  const showStatusFilter = isIntakeStatusFilterVisible(view);
  return <PageContainer width="wide"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-widest text-brand-secondary">Marriage Ministry</p><h1 className="mt-2 text-3xl font-bold">Intake Requests</h1><p className="mt-2 text-sm text-text-muted">Review prospective couples before invitation and onboarding.</p></div></div><SegmentedNavigation label="Intake request views" className="mt-6">{views.map((item) => <Link key={item.id} href={viewUrl(item.id)} aria-current={view === item.id ? "page" : undefined} className={segmentedNavigationItemClassName(view === item.id)}>{item.label}</Link>)}</SegmentedNavigation><form className={`mt-5 grid min-w-0 gap-3 rounded-lg border border-border bg-surface p-4 ${showStatusFilter ? "sm:grid-cols-[minmax(0,1fr)_auto_auto]" : "sm:grid-cols-[minmax(0,1fr)_auto]"}`}><input type="hidden" name="view" value={view} /><ClearableSearchInput id="intake-search" label="Search requests" showIcon initialValue={search} placeholder="Search name or email" /><>{showStatusFilter ? <IntakeStatusFilter key={view} status={validStatus} view={view} /> : null}</><button className="min-h-10 rounded-md bg-brand-primary px-4 text-sm font-semibold text-white">Filter</button></form>{error ? <p role="alert" className="mt-5 text-sm text-danger-strong">{error}</p> : null}<div className="mt-6 grid gap-3 md:hidden">{requests.map((request) => <Link key={request.id} href={intakeDetailHref(request.id, returnTo)} className="rounded-lg border border-border bg-surface p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"><div className="flex justify-between gap-3"><strong>{coupleDisplayName(request.people)}</strong><StatusBadge status={request.status} /></div><p className="mt-2 text-sm text-text-muted">{RELATIONSHIP_LABEL[request.relationshipStatus]} · {date(request.submittedAt)}</p></Link>)}</div><Card className="mt-6 hidden overflow-x-auto md:block"><table className="w-full min-w-[52rem] text-left text-sm"><thead className="border-b bg-surface-muted text-text-muted"><tr>{["Couple", "Intake Status", "Relationship", "Campus", "Requested Support", "Submitted", "Action"].map((label) => <th key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{requests.map((request) => <tr key={request.id} className="border-b last:border-0"><td className="px-5 py-4 font-semibold">{coupleDisplayName(request.people)}</td><td className="px-5 py-4"><StatusBadge status={request.status} /></td><td className="px-5 py-4">{RELATIONSHIP_LABEL[request.relationshipStatus]}</td><td className="px-5 py-4">{request.campusName ?? "—"}</td><td className="max-w-56 px-5 py-4 text-text-muted">{support(request.requestedSupport)}</td><td className="px-5 py-4 text-text-muted">{date(request.submittedAt)}</td><td className="px-5 py-4"><Link href={intakeDetailHref(request.id, returnTo)} className="font-semibold text-brand-primary hover:underline">Review</Link></td></tr>)}</tbody></table></Card>{!requests.length && !error ? <Card className="mt-6 p-10 text-center"><h2 className="text-lg font-bold">{empty}</h2>{view === "all" ? <p className="mt-2 text-sm text-text-muted">New counseling requests will appear here when they are added to the counseling workspace.</p> : null}</Card> : null}</PageContainer>;
}

function Person({ person, heading }: { person: IntakePerson; heading: string }) { return <div className="rounded-md bg-surface-muted p-4"><h3 className="font-bold">{heading}</h3><dl className="mt-3 grid gap-3 text-sm"><div><dt className="text-text-muted">First Name</dt><dd className="font-medium">{notProvided(person.firstName)}</dd></div><div><dt className="text-text-muted">Last Name</dt><dd className="font-medium">{notProvided(person.lastName)}</dd></div><div><dt className="text-text-muted">Phone</dt><dd className="font-medium">{formatIntakePhone(person.phone)}</dd></div><div><dt className="text-text-muted">Email</dt><dd className="break-all font-medium">{notProvided(person.email)}</dd></div><div><dt className="text-text-muted">City</dt><dd className="font-medium">{notProvided(person.city)}</dd></div></dl></div>; }
function Section({ title, children }: { title: string; children: React.ReactNode }) { return <Card className="p-5"><h2 className="text-lg font-bold">{title}</h2><div className="mt-4">{children}</div></Card>; }
export function IntakeRequestReview({ request, breadcrumbs = [{ label: "Intake Requests", href: "/intake-requests" }, { label: coupleDisplayName(request.people), current: true }], emailRecipients = [], coupleInvitations = null, internalNotes = null, canManageIntake = true, canDeleteIntake = false, canInvite = false, canCorrectStatus = false }: { request: IntakeRequestDetail; breadcrumbs?: PeopleBreadcrumb[]; emailRecipients?: IntakeEmailRecipient[]; coupleInvitations?: IntakeCoupleInvitationStatus[] | null; internalNotes?: IntakeInternalNotePage | null; canManageIntake?: boolean; canDeleteIntake?: boolean; canInvite?: boolean; canCorrectStatus?: boolean }) {
  const orderedPeople = orderCouplePartners(request.people);
  const name = coupleDisplayName(request.people);

  return (
    <PageContainer className="max-w-[1200px]">
      <PeopleBreadcrumbs items={breadcrumbs} />
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-brand-secondary">Counseling Request</p>
          <h1 className="mt-2 text-3xl font-bold">{name}</h1>
          <p className="mt-2 text-sm text-text-muted">Submitted {date(request.submittedAt)}</p>
        </div>
        <StatusBadge status={request.status} />
      </div>
      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-6">
          <Section title="Couple Information">
            <div className="grid gap-4 sm:grid-cols-2">
              {orderedPeople.map((person, index) => <Person key={person.id} person={person} heading={`Person ${index + 1}`} />)}
            </div>
          </Section>
          <Section title="Intake Details">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <dl className="grid min-w-0 flex-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-text-muted">Relationship</dt>
                  <dd className="font-medium">{RELATIONSHIP_LABEL[request.relationshipStatus]}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">Campus</dt>
                  <dd className="font-medium">{notProvided(request.campusName)}</dd>
                </div>
              </dl>
              <IntakeDetailsDialog coupleName={name}>
                <Section title="Relationship">
                  <dl className="grid gap-3 text-sm">
                    <div><dt className="text-text-muted">Relationship Status</dt><dd className="font-medium">{RELATIONSHIP_LABEL[request.relationshipStatus]}</dd></div>
                    <div><dt className="text-text-muted">Wedding Date</dt><dd className="font-medium">{formatIntakeDate(request.weddingDate)}</dd></div>
                  </dl>
                </Section>
                <Section title="Connection to Resonate">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {orderedPeople.map((person) => <div key={person.id}><p className="font-medium">{person.firstName}</p><p className="mt-1 text-sm text-text-muted">{connections(person.resonateConnections)}</p></div>)}
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm">
                    <div><dt className="text-text-muted">Campus</dt><dd className="font-medium">{notProvided(request.campusName)}</dd></div>
                    {request.campusOther ? <div><dt className="text-text-muted">Other Campus</dt><dd className="font-medium">{notProvided(request.campusOther)}</dd></div> : null}
                  </dl>
                </Section>
                <Section title="Counseling Needs">
                  <dl className="grid gap-4 text-sm">
                    <div><dt className="text-text-muted">Currently working with a Counselor/Therapist</dt><dd className="font-medium">{yesNo(request.currentlyWorkingWithCounselor)}</dd></div>
                    <div><dt className="text-text-muted">Requested Support</dt><dd className="font-medium">{support(request.requestedSupport)}</dd></div>
                    <div><dt className="text-text-muted">Goals / Outcomes</dt><dd className="mt-1 whitespace-pre-wrap">{notProvided(request.goals)}</dd></div>
                    <div><dt className="text-text-muted">Questions about the program</dt><dd className="mt-1 whitespace-pre-wrap">{notProvided(request.questions) || "Not provided"}</dd></div>
                  </dl>
                </Section>
                <Section title="Referral">
                  <dl className="grid gap-3 text-sm">
                    <div><dt className="text-text-muted">How did you find out about us?</dt><dd className="font-medium">{REFERRAL_LABEL[request.referralSource] ?? "Not provided"}</dd></div>
                    {request.referralSourceOther ? <div><dt className="text-text-muted">Other detail</dt><dd className="font-medium">{notProvided(request.referralSourceOther)}</dd></div> : null}
                  </dl>
                </Section>
                <Section title="Status History / Activity">
                  <ol className="space-y-4">
                    {request.history.map((item) => <li key={item.id} className="border-l-2 border-sidebar-border pl-4">
                      <p className="font-medium">{INTAKE_STATUS_LABEL[item.toStatus]}</p>
                      <p className="text-sm text-text-muted">{date(item.changedAt)}{item.changedByName ? ` · ${item.changedByName}` : " · Initial submission"}</p>
                      {item.toStatus === "referred_elsewhere" && item.note ? <p className="mt-1 whitespace-pre-wrap text-sm text-text-muted"><span className="font-semibold text-text-primary">Referral reason:</span> {item.note}</p> : null}
                    </li>)}
                  </ol>
                </Section>
              </IntakeDetailsDialog>
            </div>
          </Section>
          <InternalNotesCard requestId={request.id} initialPage={internalNotes} />
        </div>
        <aside className="space-y-5">
          {canManageIntake ? <IntakeStatusManager requestId={request.id} status={request.status} isSuperAdmin={canDeleteIntake} coupleName={name} deleteEligible={request.deleteEligible} canCorrectStatus={canCorrectStatus} canInvite={canInvite} /> : null}
          {canManageIntake ? <EmailsInvitationsPanel requestId={request.id} coupleName={name} recipients={emailRecipients} hasInvitedCouple={request.hasInvitedCouple} people={orderedPeople} invitations={coupleInvitations} canInvite={canInvite} /> : null}
          {request.status === "ready_to_invite" ? <section className="rounded-lg border border-success/25 bg-success-soft p-5"><h2 className="font-bold text-success-strong">Ready to Invite</h2><p className="mt-2 text-sm leading-6 text-success-strong">This request has been reviewed and approved for the next step. Couple invitation will be available in the dedicated invitation workflow.</p></section> : null}
        </aside>
      </div>
    </PageContainer>
  );
}
