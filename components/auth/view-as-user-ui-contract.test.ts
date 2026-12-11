import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const accountMenu = readFileSync(new URL("./account-menu.tsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("./view-as-user-dialog.tsx", import.meta.url), "utf8");
const searchAction = readFileSync(new URL("../../features/auth/view-as-user-actions.ts", import.meta.url), "utf8");
const workspaceShell = readFileSync(new URL("../navigation/workspace-shell.tsx", import.meta.url), "utf8");
const sidebarSource = readFileSync(new URL("../navigation/app-sidebar.tsx", import.meta.url), "utf8");

describe("View as User activation UI security contract", () => {
  it("places the menu item behind the server-rendered Super Admin role prop and retains account actions", () => {
    expect(accountMenu).toContain("{isSuperAdmin ?");
    expect(accountMenu).toContain('Impersonate User...');
    expect(accountMenu).toContain("switchWorkspace(workspace)");
    expect(accountMenu).toContain('<LogoutButton variant="menu-item"');
    expect(accountMenu).toContain('{!isImpersonating ? <LogoutButton variant="menu-item" /> : null}');
    expect(accountMenu).toContain("isImpersonating = false");
    expect(sidebarSource).toContain("isImpersonating={isImpersonating}");
    expect(workspaceShell).toContain('identity.roles.includes("super_admin")');
  });

  it("shows a search dialog with accessible role choices and activates only a selected target", () => {
    expect(dialog).toContain("Impersonate User");
    expect(dialog).toContain("Search users");
    expect(dialog).toContain('type="radio"');
    expect(dialog).toContain("aria-live=\"polite\"");
    expect(dialog).toContain("Enter at least 2 characters to search.");
    expect(dialog).toContain("No eligible users found.");
    expect(dialog).toContain("Users could not be loaded. Please try again.");
    expect(dialog).toContain("disabled={!selectedTarget}");
    expect(dialog).toContain("action={startViewAsUser}");
    expect(dialog).toContain("onSubmit={handleSearchSubmit}");
    expect(dialog).toContain("event.preventDefault()");
    expect(dialog).toContain('aria-label="Search users"');
    expect(dialog).toContain("Select an individual and workspace to view in read-only mode.");
  });

  it("uses a dynamic compact shell with aligned desktop columns and bounded results scrolling", () => {
    expect(dialog).not.toContain("h-[650px]");
    expect(dialog).toContain("max-h-[85dvh]");
    expect(dialog).toContain("min-h-32 max-h-[min(24rem,50dvh)] overflow-y-auto");
    expect(dialog).toContain("border-t border-border");
    expect(dialog).toContain("sm:w-[min(760px,calc(100vw-2rem))]");
    expect(dialog).toContain("grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]");
    expect(dialog).toContain("sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]");
    expect(dialog).not.toContain(".35fr");
    expect(dialog).not.toContain(".65fr");
    expect(dialog).toContain("min-h-16");
    expect(dialog).toContain("focus-within:ring-2");
    expect(dialog).toContain("cursor-pointer focus-within:bg-surface-muted");
    expect(dialog).toContain("title={user.displayName}");
    expect(dialog).toContain("title={workspaceDescription}");
    expect(dialog).toContain("title={user.email}");
    expect(dialog).toContain("{result.users.map((user: ViewAsUserTarget) => {");
    expect(dialog).toContain("<li key={user.id}");
    expect(dialog).toContain("Role");
    expect(dialog).toContain("Team");
    expect(dialog).not.toContain("user.individualName");
    expect(dialog).not.toContain("<legend");
  });

  it("preserves search clearing, selection semantics, and disabled activation", () => {
    expect(dialog).toContain('type="search"');
    expect(dialog).toContain("setSearchText(\"\")");
    expect(dialog).toContain("setSubmittedSearch(\"\")");
    expect(dialog).toContain("setResultState(null)");
    expect(dialog).toContain("setSelected(null)");
    expect(dialog).toContain("onChange={() => setSelected({ profileId: user.id, role })}");
    expect(dialog).toContain("aria-label={workspaceDescription}");
    expect(dialog).toContain("Selected: ${selectedTarget.user.displayName}");
    expect(dialog).toContain("if (nextQuery === null) return;");
    expect(dialog).toContain("onChange={(event) => setSearchText(event.target.value)}");
    expect(dialog).not.toContain("setSearchText(event.target.value); setSelected(null)");
    expect(dialog).toContain("disabled={!selectedTarget}");
  });

  it("enforces Super Admin and active-account authorization in the server actions", () => {
    expect(searchAction).toContain('identity.roles.includes("super_admin")');
    expect(searchAction).toContain('identity.accountStage !== "active"');
    expect(searchAction).toContain('.eq("status", "active")');
    expect(searchAction).toContain('.ilike("name", pattern)');
    expect(searchAction).toContain("SEARCHABLE_TEAM_TYPES");
    expect(searchAction).toContain("displayName: individualName");
    expect(searchAction).not.toMatch(/\.rpc\s*\(/);
    expect(searchAction).not.toContain("request_view_as_session");
    expect(searchAction).toContain("createImpersonationCookieValue");
    expect(searchAction).toContain('!["couple", "coach", "counselor", "campus_lead"].includes(workspaceValue)');
  });

  it("mounts the banner only from the server-resolved impersonation identity", () => {
    expect(workspaceShell).toContain("identity.isImpersonating ? <ViewAsBanner");
  });
});
