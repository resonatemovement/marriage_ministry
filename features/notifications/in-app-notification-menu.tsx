"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, History, LoaderCircle } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { showErrorToast } from "@/lib/toast";
import { useUnsavedChanges } from "@/components/unsaved-changes-provider";
import { loadMyInAppNotificationPage, markAllInAppNotificationsRead, markInAppNotificationRead } from "./in-app-actions";
import type { InAppNotificationCursor, InAppNotificationFeedItem, InAppNotificationPage } from "./in-app-queries";

export type InAppNotification = InAppNotificationFeedItem;

export type InAppNotificationMenuData = {
  notifications: InAppNotification[];
  unreadCount: number;
  nextCursor?: InAppNotificationCursor | null;
  readOnly?: boolean;
  error?: string | null;
};

const InAppNotificationContext = createContext<InAppNotificationMenuData | null>(null);

export function InAppNotificationProvider({ value, children }: { value: InAppNotificationMenuData; children?: ReactNode }) {
  return <InAppNotificationContext.Provider value={value}>{children}</InAppNotificationContext.Provider>;
}

export function inAppNotificationHref(notification: InAppNotification) {
  if (notification.notification_type === "new_intake_request") return notification.destination_href;
  if (notification.notification_type === "homework_completed") return notification.destination_href;
  return notification.case_session_id ? `/workspace/sessions/${notification.case_session_id}?tab=homework` : null;
}

export function relativeNotificationTime(value: string, now = Date.now()) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Recently";
  const seconds = Math.round((timestamp - now) / 1000);
  const ranges: Array<{ limit: number; unit: Intl.RelativeTimeFormatUnit; seconds: number }> = [
    { limit: 60, unit: "second", seconds: 1 },
    { limit: 3600, unit: "minute", seconds: 60 },
    { limit: 86400, unit: "hour", seconds: 3600 },
    { limit: 604800, unit: "day", seconds: 86400 },
    { limit: 2629800, unit: "week", seconds: 604800 },
    { limit: 31557600, unit: "month", seconds: 2629800 },
    { limit: Number.POSITIVE_INFINITY, unit: "year", seconds: 31557600 },
  ];
  const absolute = Math.abs(seconds);
  const range = ranges.find(({ limit }) => absolute < limit) ?? ranges[ranges.length - 1];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(Math.round(seconds / range.seconds), range.unit);
}

function intakeNotificationPeople(notification: InAppNotification) {
  return [notification.requester_name, notification.partner_name].filter((name): name is string => Boolean(name));
}

export function InAppNotificationMenu() {
  const data = useContext(InAppNotificationContext);
  const signature = `${data?.unreadCount ?? 0}:${data?.nextCursor?.id ?? ""}:${data?.notifications.map(({ id, read_at, created_at }) => `${id}:${read_at ?? ""}:${created_at}`).join("|") ?? ""}:${data?.error ?? ""}`;
  return <NotificationPopover key={signature} data={data} />;
}

function NotificationPopover({ data }: { data: InAppNotificationMenuData | null }) {
  const notifications = data?.notifications ?? [];
  const [rows, setRows] = useState(notifications);
  const [unreadCount, setUnreadCount] = useState(data?.unreadCount ?? 0);
  const [cursor, setCursor] = useState<InAppNotificationCursor | null>(data?.nextCursor ?? null);
  const [hasMore, setHasMore] = useState(data?.nextCursor != null);
  const [view, setView] = useState<"unread" | "history">("unread");
  const [open, setOpen] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [error, setError] = useState<string | null>(data?.error ?? null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { requestDiscard } = useUnsavedChanges(false);

  const unreadRows = rows.filter((notification) => !notification.read_at);

  function navigate(notification: InAppNotification) {
    const href = inAppNotificationHref(notification);
    if (!href) {
      setError("This notification's destination is unavailable. Refresh the page and try again.");
      return;
    }
    requestDiscard(() => {
      if (data?.readOnly || notification.read_at) {
        setOpen(false);
        router.push(href);
        return;
      }
      startTransition(async () => {
        const result = await markInAppNotificationRead(notification.id);
        if (!result.success) {
          setError("This notification could not be marked as read. It is still available here.");
          showErrorToast("This notification could not be marked as read. Try again.");
          return;
        }
        setRows((current) => current.map((row) => row.id === notification.id ? { ...row, read_at: new Date().toISOString() } : row));
        setUnreadCount((count) => Math.max(0, count - 1));
        setOpen(false);
        router.push(href);
      });
    });
  }

  function markOneRead(notification: InAppNotification) {
    startTransition(async () => {
      const result = await markInAppNotificationRead(notification.id);
      if (!result.success) {
        setError("This notification could not be marked as read. It is still available here.");
        return;
      }
      setRows((current) => current.map((row) => row.id === notification.id ? { ...row, read_at: new Date().toISOString() } : row));
      setUnreadCount((count) => Math.max(0, count - 1));
      setError(null);
    });
  }

  function markAllRead() {
    startTransition(async () => {
      const result = await markAllInAppNotificationsRead();
      if (!result.success) {
        setError("Notifications could not be marked as read. Your unread items are still available.");
        return;
      }
      const readAt = new Date().toISOString();
      setRows((current) => current.map((row) => row.read_at ? row : { ...row, read_at: readAt }));
      setUnreadCount(0);
      setError(null);
    });
  }

  async function loadMore() {
    if (loadingPage || !hasMore || data?.readOnly) return;
    setLoadingPage(true);
    setError(null);
    const result = await loadMyInAppNotificationPage(cursor, 50);
    setLoadingPage(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    const page: InAppNotificationPage = result.page;
    setRows((current) => [...current, ...page.items.filter((item) => !current.some((row) => row.id === item.id))]);
    setCursor(page.nextCursor);
    setHasMore(page.nextCursor !== null);
  }

  const visibleRows = view === "unread" ? unreadRows : rows;

  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"} aria-haspopup="dialog" className="relative grid size-9 place-items-center rounded-md bg-surface-muted text-text-muted transition hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
        <Bell className="size-4" aria-hidden="true" />
        {unreadCount > 0 ? <span className="absolute right-1 top-1 flex min-h-2 min-w-2 items-center justify-center rounded-full bg-brand-accent px-1 text-[10px] font-bold leading-4 text-white" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
      </button>
    </PopoverTrigger>
    <PopoverContent role="dialog" aria-label="Notifications" align="end" sideOffset={8} className="w-[min(23rem,calc(100vw-1rem))] p-0">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0"><h2 className="text-sm font-semibold text-text-primary">Notifications</h2><p className="text-xs text-text-muted">{view === "unread" ? `${unreadCount} unread` : "Notification history"}</p></div>
        <div className="flex shrink-0 items-center gap-1">
          {view === "unread" ? <button type="button" disabled={pending || data?.readOnly || unreadCount === 0} onClick={markAllRead} className="h-8 rounded-md px-2 text-xs font-medium text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50">Mark All as Read</button> : null}
          <button type="button" aria-pressed={view === "history"} onClick={() => { setView((current) => current === "history" ? "unread" : "history"); setError(null); }} className="inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted"><History className="mr-1 size-3.5" aria-hidden="true" />{view === "history" ? "Unread" : "View History"}</button>
        </div>
      </div>
      {error ? <p role="alert" className="mx-3 mt-3 rounded-md bg-danger-soft px-3 py-2 text-xs leading-5 text-danger-strong">{error}</p> : null}
      <div className="max-h-[min(64vh,27rem)] overflow-y-auto p-2" aria-busy={pending || loadingPage}>
        {visibleRows.length ? <ul className="space-y-1" aria-label={view === "unread" ? "Unread notifications" : "Notification history"}>
          {visibleRows.map((notification) => {
            const people = intakeNotificationPeople(notification);
            const label = notification.notification_type === "new_intake_request" ? "New Intake Request" : notification.title;
            const detail = notification.notification_type === "new_intake_request"
              ? [people.join(" & "), notification.campus_name].filter(Boolean).join(" · ")
              : notification.message;
            return <li key={notification.id} className={`rounded-md ${!notification.read_at ? "bg-info-soft/50" : ""}`}>
              <div className="flex items-start gap-2 px-2 py-2.5">
                <button type="button" disabled={pending} onClick={() => navigate(notification)} className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-60">
                  <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">{!notification.read_at ? <span className="size-2 shrink-0 rounded-full bg-brand-primary" aria-hidden="true" /> : null}{label}</span>
                  <span className="mt-1 block text-xs leading-5 text-text-muted">{detail || notification.message}</span>
                  <time suppressHydrationWarning dateTime={notification.submitted_at ?? notification.created_at} className="mt-1 block text-[11px] text-text-muted">{relativeNotificationTime(notification.submitted_at ?? notification.created_at)}</time>
                </button>
                {!data?.readOnly && !notification.read_at ? <button type="button" disabled={pending} aria-label={`Mark ${label} as read`} title="Mark as Read" onClick={() => markOneRead(notification)} className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-50"><Check className="size-4" aria-hidden="true" /></button> : null}
              </div>
            </li>;
          })}
        </ul> : <div className="px-3 py-7 text-center text-sm text-text-muted"><p className="font-medium text-text-primary">{error ? "Notifications are temporarily unavailable" : view === "unread" && unreadCount > 0 && hasMore ? "More unread notifications are available" : view === "unread" ? "You're all caught up" : "No notification history yet"}</p></div>}
        {hasMore && (view === "history" || unreadCount > unreadRows.length) ? <button type="button" className="mt-2 h-9 w-full rounded-md bg-surface-muted px-3 text-sm font-medium text-text-primary hover:bg-sidebar-accent focus-visible:bg-sidebar-accent disabled:cursor-not-allowed disabled:opacity-50" disabled={loadingPage} onClick={() => void loadMore()}>{loadingPage ? <><LoaderCircle className="mr-2 inline size-4 animate-spin align-text-bottom" aria-hidden="true" />Loading</> : "Load More"}</button> : null}
      </div>
    </PopoverContent>
  </Popover>;
}
