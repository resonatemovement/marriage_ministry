import { Eye, LogOut } from "lucide-react";

/** Render only from a server-verified Stage 3 session. Stage 2 never mounts it in the live shell. */
export type VerifiedViewAsBannerSession = {
  status: "active";
  subjectProfileId: string;
  subjectDisplayName: string;
  workspace: "couple" | "counselor" | "coach" | "campus_lead";
};

export function ViewAsBanner({ session, onExit }: { session: VerifiedViewAsBannerSession | null; onExit: () => void }) {
  if (!session || session.status !== "active" || !session.subjectProfileId || !session.subjectDisplayName.trim()) return null;

  return (
    <div role="status" className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-amber-100 px-4 py-2.5 text-amber-950 sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Eye className="size-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 text-sm leading-5">
          <span className="font-semibold">Viewing as {session.subjectDisplayName}</span>
          <span className="ml-2 text-amber-900">Read-only mode · Super Admin assistance</span>
        </p>
      </div>
      <button type="button" onClick={onExit} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-semibold text-amber-950 hover:bg-amber-200 focus-visible:bg-amber-200 focus-visible:outline-none">
        <LogOut className="size-4" aria-hidden="true" />
        Exit View
      </button>
    </div>
  );
}
