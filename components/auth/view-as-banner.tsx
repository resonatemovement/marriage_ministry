import { Eye, LogOut } from "lucide-react";
import { endViewAsUser } from "@/features/auth/view-as-user-actions";

/** Render only from the server-verified actor/effective request identity. */
export function ViewAsBanner({ actorDisplayName, subjectDisplayName }: { actorDisplayName: string; subjectDisplayName: string }) {
  return (
    <div role="status" data-view-as-banner className="sticky top-0 z-50 flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-[#E4F1FA] px-4 py-1.5 text-[#234F78] sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Eye className="size-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 text-sm leading-5">
          <span className="font-semibold">Viewing as {subjectDisplayName}</span>
          <span className="ml-2 text-[#416683]">Read-only mode · Super Admin assistance</span>
          <span className="ml-2 text-xs text-[#416683]">Signed in as {actorDisplayName}</span>
        </p>
      </div>
      <form action={endViewAsUser}><button type="submit" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-semibold text-[#234F78] hover:bg-[#D3E8F6] focus-visible:bg-[#D3E8F6] focus-visible:outline-none">
        <LogOut className="size-4" aria-hidden="true" />End Impersonation
      </button></form>
    </div>
  );
}
