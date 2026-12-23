import type { ReactNode } from "react";

import type { WorkspaceId } from "@/lib/workspaces";
import type { AuthenticatedIdentity } from "@/lib/auth/session";
import { getWorkspaceDefinition } from "@/lib/workspaces";

import { AppSidebar } from "./app-sidebar";
import { MobileAppHeader } from "./mobile-app-header";
import { workspaceNavigation } from "./navigation";
import { getInAppNotificationPage, getInAppNotificationUnreadCount } from "@/features/notifications/in-app-queries";
import { InAppNotificationProvider, type InAppNotificationMenuData } from "@/features/notifications/in-app-notification-menu";
import { inAppNotificationTopics } from "@/features/notifications/in-app-notification-topics";
import { InAppNotificationRealtime } from "@/features/notifications/in-app-notification-realtime";
import { getCampusLeadCampusIds } from "@/features/campus-lead/oversight-queries";
import { ViewAsBanner } from "@/components/auth/view-as-banner";
import { APPLICATION_CONTENT_SPACING_CLASS_NAME } from "@/components/layout/application-layout";

export async function WorkspaceShell({
  workspace,
  activeHref,
  identity,
  header,
  children,
}: {
  workspace: WorkspaceId;
  activeHref: string;
  identity: AuthenticatedIdentity;
  header?: ReactNode;
  children: ReactNode;
}) {
  const items = workspaceNavigation[workspace];
  let notificationMenuData: InAppNotificationMenuData = { notifications: [], unreadCount: 0, readOnly: identity.isImpersonating };
  if (workspace === "couple" && identity.isImpersonating) {
    const [pageResult, countResult] = await Promise.allSettled([
      getInAppNotificationPage(identity.id, { limit: 50 }),
      getInAppNotificationUnreadCount(identity.id),
    ]);
    const page = pageResult.status === "fulfilled" ? pageResult.value : null;
    notificationMenuData = {
      notifications: page?.items ?? [],
      unreadCount: countResult.status === "fulfilled" ? countResult.value : 0,
      nextCursor: page?.nextCursor ?? null,
      readOnly: true,
      error: pageResult.status === "rejected" || countResult.status === "rejected" ? "Notifications could not be loaded. Refresh the page and try again." : null,
    };
  } else if (!identity.isImpersonating && ["couple", "admin", "campus_lead"].includes(workspace)) {
    const [pageResult, countResult] = await Promise.allSettled([
      getInAppNotificationPage(identity.id, { limit: 50 }),
      getInAppNotificationUnreadCount(identity.id),
    ]);
    const page = pageResult.status === "fulfilled" ? pageResult.value : null;
    const count = countResult.status === "fulfilled" ? countResult.value : 0;
    notificationMenuData = {
      notifications: page?.items ?? [],
      unreadCount: count,
      nextCursor: page?.nextCursor ?? null,
      error: pageResult.status === "rejected" || countResult.status === "rejected" ? "Notifications could not be loaded. Refresh the page and try again." : null,
    };
  }
  const notificationTopics = !identity.isImpersonating && identity.roles.some((role) => role === "admin" || role === "super_admin" || role === "campus_lead")
    ? inAppNotificationTopics({
      roles: identity.roles,
      campusIds: identity.roles.includes("campus_lead") && !identity.roles.includes("admin") && !identity.roles.includes("super_admin")
        ? await getCampusLeadCampusIds()
        : [],
    })
    : [];
  const subscribeToNotifications = !identity.isImpersonating && (workspace === "couple" || notificationTopics.length > 0);

  return (
    <InAppNotificationProvider value={notificationMenuData}>
    <div className="min-h-screen bg-background">
      {identity.isImpersonating ? <ViewAsBanner actorDisplayName={identity.actorDisplayName} subjectDisplayName={identity.displayName} /> : null}
      <AppSidebar activeHref={activeHref} items={items} displayName={identity.displayName} workspaceLabel={getWorkspaceDefinition(workspace).label} workspaces={identity.workspaces} activeWorkspace={workspace} isSuperAdmin={identity.roles.includes("super_admin")} isImpersonating={identity.isImpersonating} />
      <div className="min-w-0 lg:pl-64">
        <MobileAppHeader activeHref={activeHref} workspace={workspace} displayName={identity.displayName} workspaceLabel={getWorkspaceDefinition(workspace).label} workspaces={identity.workspaces} activeWorkspace={workspace} isSuperAdmin={identity.roles.includes("super_admin")} />
        {subscribeToNotifications ? <InAppNotificationRealtime profileId={identity.id} topics={notificationTopics} homeworkChanges={workspace === "couple"} /> : null}
        {header}
        <div className={`min-w-0 ${APPLICATION_CONTENT_SPACING_CLASS_NAME}`}>{children}</div>
      </div>
    </div>
    </InAppNotificationProvider>
  );
}
