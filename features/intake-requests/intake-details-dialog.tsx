"use client";

import type { ReactNode } from "react";

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export function IntakeDetailsDialog({ coupleName, children }: { coupleName: string; children: ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className="min-h-10 rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          View Details
        </button>
      </SheetTrigger>
      <SheetContent
        side="center"
        showCloseButton={false}
        aria-describedby="intake-details-description"
        className="gap-0 overflow-hidden p-0"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 sm:px-6">
          <SheetTitle className="text-lg">Intake Details</SheetTitle>
          <SheetDescription id="intake-details-description">
            Original Intake responses for {coupleName}.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-5">{children}</div>
        </div>
        <div className="shrink-0 border-t border-border px-5 py-3 sm:px-6">
          <SheetClose asChild>
            <button
              type="button"
              className="min-h-10 rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              Close
            </button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
