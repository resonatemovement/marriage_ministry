import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { GroupedAvatars } from "@/components/shared/grouped-avatars";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CounselingSessionCard, CounselingSessionPartner } from "./queries";
import type { CounselingTeamAvailability } from "./team-availability";
import { TeamAvailabilityToggle } from "./team-availability-toggle";
import { WelcomeEmptyState } from "@/features/workspace/welcome-empty-state";
import { noCasesGuidance } from "@/features/workspace/availability-guidance";
import { OperationalHierarchyDialog } from "@/features/people/operational-hierarchy";
import type { OperationalHierarchy } from "@/features/people/operational-hierarchy-model";
import { counselingSessionPresentation, counselingSessionsGridClassName, counselingSessionsOversightCardsGridClassName, counselingSessionsOversightGridClassName, counselingSessionsRailClassName, couplePhotoSlots, sessionCardContainerClassName, sessionCardNavigation, sessionCardNavigationClassName } from "./presentation";

import { PageContainer } from "@/components/layout/page-container";

function dateTime(value: string) { return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }

function PartnerPhotos({ partners, coupleName }: { partners: CounselingSessionPartner[]; coupleName: string }) {
  const photos = couplePhotoSlots(partners);
  return <GroupedAvatars people={photos} label={`${coupleName} partner photos`} className="justify-start" />;
}

function SessionCard({ card }: { card: CounselingSessionCard }) {
  const { state } = card;
  const presentation = counselingSessionPresentation(state);
  const { statusLabel, homework } = presentation;
  const navigation = sessionCardNavigation(card.caseId, card.coupleName);
  return <Card className={sessionCardContainerClassName}>
    <Link href={navigation.href} aria-label={navigation.label} className={sessionCardNavigationClassName}><span className="sr-only">{navigation.label}</span></Link>
    <div className="pointer-events-none relative z-0 flex min-w-0 flex-1 items-start gap-4">
      <PartnerPhotos partners={card.partners} coupleName={card.coupleName} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <h2 className="font-heading min-w-0 text-lg font-bold leading-snug text-text-primary">{card.coupleName}</h2>
          <Badge className={state.kind === "completed" ? "bg-success-soft text-success-strong" : "bg-info-soft text-info-strong"}>{statusLabel}</Badge>
        </div>
        <p className="mt-2 text-sm font-medium text-text-secondary">{presentation.sessionTitle}</p>
      <dl className="mt-3 grid gap-x-5 gap-y-2 border-t border-border/70 pt-3 text-sm sm:grid-cols-2">
        {homework ? <div className="flex justify-between gap-3"><dt className="text-text-muted">Homework</dt><dd className={homework === "Completed" ? "font-medium text-success-strong" : "font-medium text-amber-800"}>{homework}</dd></div> : null}
        <div className="flex justify-between gap-3"><dt className="shrink-0 text-text-muted">Next Meeting</dt><dd className="text-right text-text-primary">{state.nextMeeting ? <span className="inline-flex items-start justify-end gap-1"><CalendarDays className="mt-0.5 size-4 shrink-0 text-text-muted" />{dateTime(state.nextMeeting.startsAt)} · {state.nextMeeting.location}</span> : "Not scheduled"}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-text-muted">Progress</dt><dd className="text-right text-text-primary">{presentation.progress}</dd></div>
      </dl>
      </div>
    </div>
  </Card>;
}

export function SessionsWorkspace({ cards, workspaceRail, className, isCoachWorkspace = false, isCampusLeadWorkspace = false, availability = null, hierarchy = null, currentTeamId = "", readOnly = false }: { cards: CounselingSessionCard[]; workspaceRail?: ReactNode; className?: string; isCoachWorkspace?: boolean; isCampusLeadWorkspace?: boolean; availability?: CounselingTeamAvailability | null; hierarchy?: OperationalHierarchy | null; currentTeamId?: string; readOnly?: boolean }) {
  const railLayout = Boolean(workspaceRail);
  const sessionCards = cards.map((card) => <SessionCard key={card.caseId} card={card} />);
  const emptyState = !cards.length ? <div><WelcomeEmptyState title={isCoachWorkspace ? "Your team is ready to serve" : "Your case list is clear"} message={noCasesGuidance(isCoachWorkspace ? "coach" : isCampusLeadWorkspace ? "campus_lead" : "counselor", availability?.acceptingNewCouples)} /></div> : null;
  return <PageContainer className={className}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
        <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">Counseling workspace</p>
        <h1 className="font-heading mt-1 text-3xl font-bold text-text-primary">Sessions</h1>
        <p className="mt-2 text-sm text-text-muted">{readOnly ? "View assigned counseling cases, current Sessions, and progress." : "Open a counseling case to schedule meetings and manage its current Session."}</p>
        </div>
        {!readOnly && (availability || hierarchy) ? <div className="flex flex-col items-start gap-3 sm:items-end sm:pt-2">
          {availability ? <TeamAvailabilityToggle teamId={availability.teamId} initialValue={availability.acceptingNewCouples} /> : null}
          {hierarchy ? <OperationalHierarchyDialog hierarchy={hierarchy} currentId={currentTeamId || availability?.teamId || ""} /> : null}
        </div> : null}
      </header>
      {railLayout ? <section aria-label="Counseling workspace" className={cn(counselingSessionsOversightGridClassName, "mt-4")}>
        <div className={counselingSessionsOversightCardsGridClassName}>{sessionCards}{emptyState}</div>
        <aside className={counselingSessionsRailClassName}>{workspaceRail}</aside>
      </section> : <section aria-label="Counseling Sessions" className={counselingSessionsGridClassName}>
        {sessionCards}
        {emptyState}
      </section>}
  </PageContainer>;
}
