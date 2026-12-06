import type { PropsWithChildren } from "react";

import { cn } from "@/lib/utils";

/** Shared continuous-document layout for Homework blocks in read-only and participant views. */
export function HomeworkContentBlock({ children, className }: PropsWithChildren<{ className?: string }>) {
  return <section className={cn("min-w-0 w-full text-left", className)}>{children}</section>;
}

/** Homework content uses the available page width rather than the document-style material column. */
export const homeworkRichTextClassName = "mx-0 w-full max-w-none p-0 text-left";
