"use client";

import { Check, ChevronDown, Eye, Settings } from "lucide-react";
import { useState, useTransition } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { switchWorkspace } from "@/lib/auth/actions";
import { getWorkspaceDefinition, type WorkspaceId } from "@/lib/workspaces";
import { ViewAsUserDialog } from "@/components/auth/view-as-user-dialog";

function initials(displayName: string) {
  return displayName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AccountMenu({
  displayName,
  workspaceLabel,
  workspaces,
  activeWorkspace,
  isSuperAdmin = false,
  isImpersonating = false,
  className,
}: {
  displayName: string;
  workspaceLabel: string;
  workspaces: readonly WorkspaceId[];
  activeWorkspace: WorkspaceId;
  isSuperAdmin?: boolean;
  isImpersonating?: boolean;
  className?: string;
}) {
  const [isSwitching, startTransition] = useTransition();
  const [viewAsOpen, setViewAsOpen] = useState(false);

  function selectWorkspace(workspace: WorkspaceId) {
    if (workspace === activeWorkspace) return;
    startTransition(() => switchWorkspace(workspace));
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Open account menu for ${displayName}`}
            className={cn(
              "flex w-full min-w-0 items-center gap-3 rounded-md px-3 py-2 text-left transition hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
              className,
            )}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-primary text-xs font-bold text-white">
              {initials(displayName)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-sidebar-foreground">{displayName}</span>
              <span className="block truncate text-xs text-sidebar-muted">{workspaceLabel}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-56">
          <DropdownMenuLabel>{displayName}</DropdownMenuLabel>
          <DropdownMenuLabel className="pt-0">{workspaceLabel}</DropdownMenuLabel>
          {workspaces.length > 1 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
              {workspaces.map((workspace) => {
                const isActive = workspace === activeWorkspace;
                return (
                  <DropdownMenuItem
                    key={workspace}
                    disabled={isSwitching}
                    onSelect={() => selectWorkspace(workspace)}
                  >
                    <Check
                      className={cn("size-4", !isActive && "opacity-0")}
                      aria-hidden="true"
                    />
                    {getWorkspaceDefinition(workspace).label}
                  </DropdownMenuItem>
                );
              })}
            </>
          ) : null}
          {isSuperAdmin ? <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setViewAsOpen(true)}>
              <Eye className="size-4" aria-hidden="true" />
              Impersonate User...
            </DropdownMenuItem>
          </> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled>
            <Settings className="size-4" aria-hidden="true" />
            Profile Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {!isImpersonating ? <LogoutButton variant="menu-item" /> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <ViewAsUserDialog open={viewAsOpen} onOpenChange={setViewAsOpen} />
    </>
  );
}
