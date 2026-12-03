"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SegmentedNavigation, segmentedNavigationItemClassName } from "@/components/ui/segmented-navigation";
import { sessionWorkspaceHref, type SessionWorkspace } from "./workspace";

export function SessionWorkspaceNavigation({ sessionId, activeWorkspace, className, canManageCounselorMaterial = false }: {
  sessionId: string | null;
  activeWorkspace: SessionWorkspace;
  className?: string;
  canManageCounselorMaterial?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingWorkspace, setPendingWorkspace] = useState<SessionWorkspace | null>(null);

  function selectWorkspace(workspace: SessionWorkspace) {
    if (!sessionId || workspace === activeWorkspace || isPending) return;
    setPendingWorkspace(workspace);
    startTransition(() => router.push(sessionWorkspaceHref(sessionId, workspace), { scroll: false }));
  }

  return <SegmentedNavigation label="Session authoring workspaces" className={className}>
    <button type="button" aria-current={activeWorkspace === "material" ? "page" : undefined} onClick={() => selectWorkspace("material")} className={segmentedNavigationItemClassName(activeWorkspace === "material")}>
      Session Material
    </button>
    <button type="button" disabled={!sessionId || (isPending && pendingWorkspace !== "homework")} aria-current={activeWorkspace === "homework" ? "page" : undefined} onClick={() => selectWorkspace("homework")} className={`${segmentedNavigationItemClassName(activeWorkspace === "homework")} disabled:cursor-not-allowed disabled:opacity-50`}>
      Homework
    </button>
    {canManageCounselorMaterial ? <button type="button" disabled={!sessionId || isPending} aria-current={activeWorkspace === "counselor-material" ? "page" : undefined} onClick={() => selectWorkspace("counselor-material")} className={`${segmentedNavigationItemClassName(activeWorkspace === "counselor-material")} disabled:cursor-not-allowed disabled:opacity-50`}>
      Counselor Material
    </button> : null}
    {isPending ? <span className="sr-only" role="status">Loading {pendingWorkspace === "homework" ? "Homework" : pendingWorkspace === "counselor-material" ? "Counselor Material" : "Session Material"}</span> : null}
  </SegmentedNavigation>;
}
