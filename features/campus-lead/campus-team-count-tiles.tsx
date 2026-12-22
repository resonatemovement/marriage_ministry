import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { TeamDirectoryRow } from "./oversight-queries";

export function CampusTeamCountTiles({ teams, coupleCount }: { teams: readonly TeamDirectoryRow[]; coupleCount: number }) {
  const coachCount = new Set(teams.filter(({ team_type }) => team_type === "coach_team").map(({ team_id }) => team_id)).size;
  const counselorCount = new Set(teams.filter(({ team_type }) => team_type === "counselor_team").map(({ team_id }) => team_id)).size;
  return <Card aria-label="Across your campuses" className="h-full p-5">
    <h2 className="font-heading text-base font-bold text-text-primary">Across Your Campuses</h2>
    <p className="mt-1 text-sm text-text-muted">Active Coach and Counselor Teams and Couples across your assigned campuses</p>
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      {([
        { label: "Coach Teams", filter: "coaches", count: coachCount, href: "/people?filter=coaches&campusId=" },
        { label: "Counselor Teams", filter: "counselors", count: counselorCount, href: "/people?filter=counselors&campusId=" },
        { label: "Couples", filter: "couples", count: coupleCount, href: "/people?filter=couples&campusId=" },
      ] as const).map(({ label, filter, count, href }) => <Card key={filter} className="p-0">
        <Link href={href} aria-label={`View ${label}: ${count ?? "unavailable"}`} className="flex min-h-24 items-center gap-4 rounded-md p-5 transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none">
          <Users className="size-5 shrink-0 text-brand-secondary" aria-hidden="true" />
          <span className="min-w-0 flex-1"><span className="block font-heading text-2xl font-extrabold text-text-primary">{count ?? "—"}</span><span className="mt-1 block text-sm font-semibold text-text-primary">{label}</span></span>
          <ChevronRight className="size-5 shrink-0 text-text-muted" aria-hidden="true" />
        </Link>
      </Card>)}
    </div>
  </Card>;
}
