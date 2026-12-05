import Link from "next/link";

import { GroupedAvatars, type GroupedAvatarPerson } from "@/components/shared/grouped-avatars";
import { Card } from "@/components/ui/card";

export function CounselingCaseOverview({
  coupleName,
  partners,
  eyebrow,
  description,
  partnerNames,
  counselingStatus,
  currentSession,
  upcomingMeeting,
  currentSessionDetail,
  identityHref,
}: {
  coupleName: string;
  partners: readonly (GroupedAvatarPerson | null)[];
  eyebrow: string;
  description: string;
  partnerNames?: string | null;
  counselingStatus: string;
  currentSession: string;
  upcomingMeeting: string;
  currentSessionDetail?: string | null;
  identityHref?: string | null;
}) {
  const identity = <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
    {partners.length ? <GroupedAvatars people={partners} label={`${coupleName} partner photos`} /> : null}
    <div className="min-w-0">
      <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-brand-secondary">{eyebrow}</p>
      <h1 className="font-heading mt-1 break-words text-3xl font-bold text-text-primary">{coupleName}</h1>
      {partnerNames ? <p className="mt-1 break-words text-xs text-text-muted">{partnerNames}</p> : null}
      <p className="mt-2 break-words text-sm text-text-muted">{description}</p>
    </div>
  </div>;

  return <Card className="min-w-0 p-5">
    {identityHref ? <Link href={identityHref} className="block rounded-md focus-visible:bg-surface-muted">{identity}</Link> : identity}
    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Counseling Status</p><p className="mt-1 break-words text-sm font-semibold text-text-primary">{counselingStatus}</p></div>
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Current Session</p><p className="mt-1 break-words text-sm font-semibold text-text-primary">{currentSession}</p>{currentSessionDetail ? <p className="mt-1 break-words text-xs text-text-muted">{currentSessionDetail}</p> : null}</div>
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Upcoming Meeting</p><p className="mt-1 break-words text-sm font-semibold text-text-primary">{upcomingMeeting}</p></div>
    </div>
  </Card>;
}
