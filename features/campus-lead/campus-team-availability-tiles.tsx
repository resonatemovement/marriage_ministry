import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";

import { Card } from "@/components/ui/card";
import { teamAvailabilityDirectoryHref, type DashboardAvailabilityTeam } from "@/features/dashboard/team-availability";

export function CampusTeamAvailabilityTiles({ teams, error = false }: { teams: readonly DashboardAvailabilityTeam[] | null; error?: boolean }) {
  const coachCount = teams ? new Set(teams.filter(({ role }) => role === "Coach").map(({ id }) => id)).size : null;
  const counselorCount = teams ? new Set(teams.filter(({ role }) => role === "Counselor").map(({ id }) => id)).size : null;

  return <Card id="team-availability" className="p-5">
    <div>
      <h2 className="font-heading text-base font-bold text-text-primary">Team Availability</h2>
      <p className="mt-1 text-sm text-text-muted">Active teams accepting new Couples with no current assignments</p>
    </div>
    {error ? <p role="status" className="mt-5 text-sm text-text-muted">Team Availability is temporarily unavailable.</p> : <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {([
        { label: "Coach Teams", role: "Coach" as const, count: coachCount ?? 0 },
        { label: "Counselor Teams", role: "Counselor" as const, count: counselorCount ?? 0 },
      ]).map(({ label, role, count }) => <Card key={role} className="p-0">
        <Link href={teamAvailabilityDirectoryHref(role)} aria-label={`View eligible ${label}: ${count}`} className="flex min-h-24 items-center gap-4 rounded-md p-5 transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none">
          <Users className="size-5 shrink-0 text-brand-secondary" aria-hidden="true" />
          <span className="min-w-0 flex-1"><span className="block font-heading text-2xl font-extrabold text-text-primary">{count}</span><span className="mt-1 block text-sm font-semibold text-text-primary">{label}</span></span>
          <ChevronRight className="size-5 shrink-0 text-text-muted" aria-hidden="true" />
        </Link>
      </Card>)}
    </div>}
  </Card>;
}
