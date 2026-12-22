"use client";

import { Card } from "@/components/ui/card";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CaseProgressRow, OversightTeamList } from "./oversight-progress";
import type { OversightTeamNode } from "./oversight-rail-queries";
import type { WorkspaceTeamRelationship } from "./workspace-queries";

export function CampusLeadCoachesRail({ coaches }: { coaches: OversightTeamNode[] }) {
  return <OversightTeamList title="Coaches" teams={coaches} empty="No coaches assigned." />;
}

export function CoachCounselorsRail({ counselors }: { counselors: OversightTeamNode[] }) {
  return <Card className="min-w-0 p-4">
    <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-base font-semibold text-text-primary">Counselors</h2><span className="text-sm font-medium text-text-muted">{counselors.length}</span></div>
    {counselors.length ? <div className="mt-3 divide-y divide-border">{counselors.map((team) => <Collapsible key={team.id} className="min-w-0">
      <div className="flex min-w-0 items-center gap-2 py-3 first:pt-0 last:pb-0">
        <CollapsibleTrigger className="group grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none" aria-label={`Show counseling progress for ${team.name}`}>
          <ChevronRight className="size-4 group-data-[state=open]:hidden" aria-hidden="true" />
          <ChevronDown className="hidden size-4 group-data-[state=open]:block" aria-hidden="true" />
        </CollapsibleTrigger>
        <div className="min-w-0 flex-1"><Link href={team.href} className="block break-words text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent">{team.name}</Link><p className="mt-0.5 text-xs text-text-muted">{team.campus ? `${team.campus} · ` : ""}{team.cases.length} {team.cases.length === 1 ? "Couple" : "Couples"}</p></div>
      </div>
      <CollapsibleContent className="pb-3 pl-10">
        {team.cases.length ? <div className="space-y-2">{team.cases.map((item) => <CaseProgressRow key={item.caseId} item={item} href={`/workspace/oversight/teams/${team.id}/cases/${item.caseId}`} />)}</div> : <p className="text-xs text-text-muted">No active Couples assigned.</p>}
      </CollapsibleContent>
    </Collapsible>)}</div> : <p className="mt-3 text-sm text-text-muted">No counselors assigned.</p>}
  </Card>;
}

export function WorkspaceRelationshipCard({ title, relationships, empty }: { title: string; relationships: readonly WorkspaceTeamRelationship[]; empty: string }) {
  return <Card className="min-w-0 p-4">
    <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-base font-semibold text-text-primary">{title}</h2><span className="text-sm font-medium text-text-muted">{relationships.length}</span></div>
    {relationships.length ? <div className="mt-3 max-h-[24rem] divide-y divide-border overflow-y-auto">{relationships.map((team) => <div key={team.id} className="py-3 first:pt-0 last:pb-0"><Link href={team.href} className="break-words text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent">{team.name}</Link>{team.campus ? <p className="mt-0.5 break-words text-xs text-text-muted">{team.campus}</p> : null}</div>)}</div> : <p className="mt-3 text-sm text-text-muted">{empty}</p>}
  </Card>;
}
