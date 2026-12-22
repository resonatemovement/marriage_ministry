"use client";

import { cn } from "@/lib/utils";
import { InAppNotificationMenu } from "@/features/notifications/in-app-notification-menu";

export function GlobalActions({ className }: { className?: string }) {
  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      <InAppNotificationMenu />
    </div>
  );
}
