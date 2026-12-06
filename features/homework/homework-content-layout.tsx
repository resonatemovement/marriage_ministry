import type { PropsWithChildren } from "react";

import { cn } from "@/lib/utils";

/** Single paper-like surface shared by Homework readers and previews. */
export function HomeworkDocumentContainer({ children, className }: PropsWithChildren<{ className?: string }>) {
  return <div className={cn("min-w-0 w-full rounded-lg border border-border bg-white p-5 shadow-sm sm:p-6", className)}>{children}</div>;
}

/** Shared continuous-document layout for Homework blocks in read-only and participant views. */
export function HomeworkContentBlock({ children, className }: PropsWithChildren<{ className?: string }>) {
  return <section className={cn("min-w-0 w-full text-left", className)}>{children}</section>;
}

/** Homework uses full-width text and lets the shared block gap own outer spacing. */
export const homeworkRichTextClassName = "mx-0 w-full max-w-none p-0 text-left [&_.tiptap>*:first-child]:mt-0 [&_.tiptap>*:last-child]:mb-0";
