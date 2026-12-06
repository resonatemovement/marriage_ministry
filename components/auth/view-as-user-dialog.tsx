"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog } from "radix-ui";
import { Search, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import { focusFirstDialogTextField } from "@/components/ui/dialog-focus";
import { searchViewAsUsers, type ViewAsUserSearchResult, type ViewAsUserTarget } from "@/features/auth/view-as-user-actions";
import type { ViewAsWorkspaceRole } from "@/features/auth/view-as-user";

type SelectedWorkspace = { profileId: string; role: ViewAsWorkspaceRole };

export function ViewAsUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [searchText, setSearchText] = useState("");
  const [resultState, setResultState] = useState<{ query: string; result: ViewAsUserSearchResult } | null>(null);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [loadingQuery, setLoadingQuery] = useState("");
  const normalizedSearch = searchText.trim().replace(/\s+/g, " ");
  const result = resultState?.query === normalizedSearch ? resultState.result : null;
  const loading = loadingQuery === normalizedSearch;
  const searchPending = normalizedSearch.length >= 2 && normalizedSearch.length <= 100 && (loading || result === null);

  useEffect(() => {
    if (!open || normalizedSearch.length < 2 || normalizedSearch.length > 100) return;

    let current = true;
    const timeout = window.setTimeout(() => {
      setLoadingQuery(normalizedSearch);
      void searchViewAsUsers(normalizedSearch).then((nextResult) => {
        if (current) setResultState({ query: normalizedSearch, result: nextResult });
      }).catch(() => {
        if (current) setResultState({ query: normalizedSearch, result: { status: "unavailable" } });
      }).finally(() => {
        if (current) setLoadingQuery((query) => query === normalizedSearch ? "" : query);
      });
    }, 250);

    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [normalizedSearch, open]);

  const selectedTarget = useMemo(() => {
    if (!selected || result?.status !== "ok") return null;
    const user = result.users.find(({ id }) => id === selected.profileId);
    const workspace = user?.workspaces.find(({ role }) => role === selected.role);
    return user && workspace ? { user, workspace } : null;
  }, [result, selected]);

  function changeOpen(nextOpen: boolean) {
    if (!nextOpen) {
      setSearchText("");
      setSelected(null);
    }
    onOpenChange(nextOpen);
  }

  const tooLong = normalizedSearch.length > 100;
  const statusText = result?.status === "unauthorized"
    ? "You are not authorized to search users."
    : result?.status === "unavailable"
      ? "Users could not be loaded. Please try again."
      : null;

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby="view-as-user-description"
          onOpenAutoFocus={focusFirstDialogTextField}
          className="fixed inset-x-3 top-1/2 z-50 flex max-h-[90dvh] -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-background shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(600px,calc(100vw-2rem))] sm:-translate-x-1/2"
        >
          <header className="relative shrink-0 border-b border-border px-4 py-4 pr-12 sm:px-5">
            <Dialog.Title className="font-heading text-lg font-bold text-text-primary">View as User</Dialog.Title>
            <Dialog.Description id="view-as-user-description" className="mt-1 text-sm text-text-muted">
              Select a user to view their workspace in read-only mode.
            </Dialog.Description>
            <Dialog.Close aria-label="Close View as User dialog" className="absolute right-3 top-3 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none">
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
            <label className="block text-sm font-semibold text-text-primary" htmlFor="view-as-user-search">Search users</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
              <Input
                id="view-as-user-search"
                type="search"
                autoComplete="off"
                value={searchText}
                onChange={(event) => { setSearchText(event.target.value); setSelected(null); }}
                placeholder="Name or email"
                aria-controls="view-as-user-results"
                aria-invalid={tooLong || undefined}
                className="pl-9 text-base sm:text-sm"
              />
            </div>
            {tooLong ? <p className="text-sm text-danger-strong">Search must be 100 characters or fewer.</p> : null}
            <div id="view-as-user-results" aria-live="polite" aria-busy={searchPending}>
              {searchPending ? <p className="py-4 text-center text-sm text-text-muted">Searching users…</p> : null}
              {!searchPending && statusText ? <p role="alert" className="py-4 text-center text-sm text-danger-strong">{statusText}</p> : null}
              {!searchPending && !statusText && normalizedSearch.length < 2 ? <p className="py-4 text-center text-sm text-text-muted">Enter at least 2 characters to search.</p> : null}
              {!searchPending && !statusText && !tooLong && normalizedSearch.length >= 2 && result?.status === "ok" && !result.users.length ? <p className="py-4 text-center text-sm text-text-muted">No eligible users found.</p> : null}
              {!searchPending && result?.status === "ok" && result.users.length ? (
                <ul className="space-y-2">
                  {result.users.map((user: ViewAsUserTarget) => (
                    <li key={user.id} className="min-w-0 rounded-lg border border-border p-3">
                      <p className="break-words text-sm font-semibold text-text-primary">{user.displayName}</p>
                      {user.email ? <p className="mt-0.5 break-all text-xs text-text-muted">{user.email}</p> : null}
                      <fieldset className="mt-3">
                        <legend className="mb-1.5 text-xs font-semibold text-text-muted">Workspace</legend>
                        <div className="flex flex-wrap gap-x-4 gap-y-2">
                          {user.workspaces.map(({ role, label }) => {
                            const checked = selected?.profileId === user.id && selected.role === role;
                            return (
                              <label key={role} className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-sm text-text-primary">
                                <input
                                  type="radio"
                                  name={`view-as-user-${user.id}`}
                                  value={role}
                                  checked={checked}
                                  onChange={() => setSelected({ profileId: user.id, role })}
                                  className="size-4 accent-brand-primary"
                                />
                                {label}
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <footer className="shrink-0 border-t border-border px-4 py-3 sm:px-5">
            {selectedTarget ? <p className="mb-2 break-words text-xs text-text-muted">Selected: {selectedTarget.user.displayName} · {selectedTarget.workspace.label}</p> : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-text-muted">View as User will be available after security setup is complete.</p>
              <button type="button" disabled className="min-h-10 w-full shrink-0 cursor-not-allowed rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white opacity-50 sm:w-auto">
                View as User
              </button>
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
