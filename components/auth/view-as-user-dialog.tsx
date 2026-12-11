"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { Search, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import { focusFirstDialogTextField } from "@/components/ui/dialog-focus";
import { searchViewAsUsers, startViewAsUser, type ViewAsUserSearchResult, type ViewAsUserTarget } from "@/features/auth/view-as-user-actions";
import { nextViewAsSearchQuery, normalizeViewAsSearchQuery } from "@/features/auth/view-as-user";
import type { ViewAsWorkspaceRole } from "@/features/auth/view-as-user";

type SelectedWorkspace = { profileId: string; role: ViewAsWorkspaceRole };

export function ViewAsUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [searchText, setSearchText] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [resultState, setResultState] = useState<{ query: string; result: ViewAsUserSearchResult } | null>(null);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [loadingQuery, setLoadingQuery] = useState("");
  const normalizedSearch = normalizeViewAsSearchQuery(searchText);
  const result = resultState?.query === submittedSearch ? resultState.result : null;
  const loading = loadingQuery === submittedSearch;
  const searchPending = submittedSearch.length >= 2 && submittedSearch.length <= 100 && (loading || result === null);

  useEffect(() => {
    if (!open || submittedSearch.length < 2 || submittedSearch.length > 100) return;

    let current = true;
    const timeout = window.setTimeout(() => {
      setLoadingQuery(submittedSearch);
      void searchViewAsUsers(submittedSearch).then((nextResult) => {
        if (current) setResultState({ query: submittedSearch, result: nextResult });
      }).catch(() => {
        if (current) setResultState({ query: submittedSearch, result: { status: "unavailable" } });
      }).finally(() => {
        if (current) setLoadingQuery((query) => query === submittedSearch ? "" : query);
      });
    }, 250);

    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [open, submittedSearch]);

  const selectedTarget = useMemo(() => {
    if (!selected || result?.status !== "ok") return null;
    const user = result.users.find(({ id }) => id === selected.profileId);
    const workspace = user?.workspaces.find(({ role }) => role === selected.role);
    return user && workspace ? { user, workspace } : null;
  }, [result, selected]);

  function changeOpen(nextOpen: boolean) {
    if (!nextOpen) {
      setSearchText("");
      setSubmittedSearch("");
      setResultState(null);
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

  function submitSearch() {
    const nextQuery = nextViewAsSearchQuery(searchText, submittedSearch);
    if (nextQuery === null) return;
    setSubmittedSearch(nextQuery);
    setResultState(null);
    setSelected(null);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitSearch();
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby="view-as-user-description"
          onOpenAutoFocus={focusFirstDialogTextField}
          className="fixed inset-x-3 top-1/2 z-50 max-h-[85dvh] -translate-y-1/2 overflow-hidden rounded-xl bg-background shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(760px,calc(100vw-2rem))] sm:-translate-x-1/2"
        >
          <header className="relative border-b border-border px-4 py-3 pr-12 sm:px-5">
            <Dialog.Title className="font-heading text-lg font-bold text-text-primary">Impersonate User</Dialog.Title>
            <Dialog.Description id="view-as-user-description" className="mt-1 text-sm text-text-muted">
              Select an individual and workspace to view in read-only mode.
            </Dialog.Description>
            <Dialog.Close aria-label="Close View as User dialog" className="absolute right-3 top-3 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none">
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="px-4 py-3 sm:px-5">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-text-primary" htmlFor="view-as-user-search">Search users</label>
              <form onSubmit={handleSearchSubmit} className="relative">
                <Input
                  id="view-as-user-search"
                  type="search"
                  autoComplete="off"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Name, email, or team"
                  aria-controls="view-as-user-results"
                  aria-invalid={tooLong || undefined}
                  className="pr-10 text-base sm:text-sm"
                />
                <button type="submit" aria-label="Search users" className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:bg-surface-muted focus-visible:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50">
                  <Search className="size-4" aria-hidden="true" />
                </button>
              </form>
              {tooLong ? <p className="text-sm text-danger-strong">Search must be 100 characters or fewer.</p> : null}
            </div>
            <div id="view-as-user-results" className="min-h-32 max-h-[min(24rem,50dvh)] overflow-y-auto pt-3" aria-live="polite" aria-busy={searchPending}>
              {searchPending ? <p className="py-4 text-center text-sm text-text-muted">Searching users…</p> : null}
              {!searchPending && statusText ? <p role="alert" className="py-4 text-center text-sm text-danger-strong">{statusText}</p> : null}
              {!searchPending && !statusText && submittedSearch.length < 2 ? <p className="py-4 text-center text-sm text-text-muted">Enter at least 2 characters to search.</p> : null}
              {!searchPending && !statusText && submittedSearch.length >= 2 && result?.status === "ok" && !result.users.length ? <p className="py-4 text-center text-sm text-text-muted">No eligible users found.</p> : null}
              {!searchPending && result?.status === "ok" && result.users.length ? (
                <>
                  <div className="mb-1 hidden grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] gap-3 px-3 text-[11px] font-semibold uppercase tracking-wide text-text-muted sm:grid" aria-hidden="true">
                    <span>Individual</span>
                    <span>Role</span>
                    <span>Team</span>
                  </div>
                  <ul className="overflow-hidden rounded-lg border border-border divide-y divide-border">
                  {result.users.map((user: ViewAsUserTarget) => {
                    const singleWorkspace = user.workspaces.length === 1;
                    const primaryWorkspace = user.workspaces[0];
                    const selectedProfile = selected?.profileId === user.id;
                    const gridClassName = "grid min-w-0 grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] sm:gap-3";
                    const profileDetails = <div className="min-w-0"><span className="block truncate text-sm font-semibold text-text-primary" title={user.displayName}>{user.displayName}</span>{user.email ? <span className="block truncate text-xs text-text-muted" title={user.email}>{user.email}</span> : null}</div>;
                    const roleCell = <div className="min-w-0 pl-9 text-xs text-text-muted sm:pl-0">{user.workspaces.map(({ role, label }) => <span key={`${user.id}-${role}-label`} className="block truncate" title={label}>{label}</span>)}</div>;
                    const teamCell = <div className="min-w-0 pl-9 text-xs text-text-muted sm:pl-0">{user.workspaces.map(({ role, teamName }) => <span key={`${user.id}-${role}-team`} className="block truncate" title={teamName ?? undefined}>{teamName ?? "—"}</span>)}</div>;
                    const profileCell = singleWorkspace && primaryWorkspace
                      ? <div className="flex min-w-0 items-start gap-2"><input type="radio" name={`view-as-user-${user.id}`} value={primaryWorkspace.role} checked={selected?.profileId === user.id && selected.role === primaryWorkspace.role} onChange={() => setSelected({ profileId: user.id, role: primaryWorkspace.role })} aria-label={[primaryWorkspace.label, primaryWorkspace.teamName].filter(Boolean).join(" · ")} className="mt-0.5 size-4 shrink-0 accent-brand-primary" />{profileDetails}</div>
                      : <div className="flex min-w-0 items-start gap-2"><div className="flex shrink-0 flex-col gap-1 pt-0.5" role="radiogroup" aria-label={`Workspace for ${user.displayName}`}>{user.workspaces.map(({ role, label, teamName }) => { const workspaceDescription = [label, teamName].filter(Boolean).join(" · "); return <label key={`${user.id}-${role}`} className="grid size-7 cursor-pointer place-items-center rounded-md transition-colors hover:bg-surface-muted focus-within:bg-surface-muted focus-within:ring-2 focus-within:ring-brand-primary/50" title={workspaceDescription}><input type="radio" name={`view-as-user-${user.id}`} value={role} checked={selected?.profileId === user.id && selected.role === role} onChange={() => setSelected({ profileId: user.id, role })} aria-label={workspaceDescription} className="size-4 accent-brand-primary" /></label>; })}</div>{profileDetails}</div>;
                    const rowCells = <>{profileCell}{roleCell}{teamCell}</>;
                    return <li key={user.id} className={`min-h-16 min-w-0 px-3 py-2 transition-colors hover:bg-surface-muted ${selectedProfile ? "bg-brand-primary/5" : ""}`}>{singleWorkspace ? <label className={`${gridClassName} cursor-pointer focus-within:bg-surface-muted focus-within:ring-2 focus-within:ring-brand-primary/50`}>{rowCells}</label> : <div className={gridClassName}>{rowCells}</div>}</li>;
                  })}
                  </ul>
                </>
              ) : null}
            </div>
          </div>

          <footer className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 sm:px-5">
            <p className="min-w-0 truncate text-xs text-text-muted">{selectedTarget ? `Selected: ${selectedTarget.user.displayName}` : "Select an individual"}</p>
            <form action={startViewAsUser} className="shrink-0">
              <input type="hidden" name="targetProfileId" value={selectedTarget?.user.id ?? ""} />
              <input type="hidden" name="workspace" value={selectedTarget?.workspace.role ?? ""} />
              <button type="submit" disabled={!selectedTarget} className="min-h-9 rounded-md bg-brand-primary px-4 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                Impersonate User
              </button>
            </form>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
