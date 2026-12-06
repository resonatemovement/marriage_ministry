import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const accountMenu = readFileSync(new URL("./account-menu.tsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("./view-as-user-dialog.tsx", import.meta.url), "utf8");
const searchAction = readFileSync(new URL("../../features/auth/view-as-user-actions.ts", import.meta.url), "utf8");
const workspaceShell = readFileSync(new URL("../navigation/workspace-shell.tsx", import.meta.url), "utf8");

describe("View as User Stage 2 UI security contract", () => {
  it("places the menu item behind the server-rendered Super Admin role prop and retains account actions", () => {
    expect(accountMenu).toContain("{isSuperAdmin ?");
    expect(accountMenu).toContain('View as User...');
    expect(accountMenu).toContain("switchWorkspace(workspace)");
    expect(accountMenu).toContain('<LogoutButton variant="menu-item"');
    expect(workspaceShell).toContain('identity.roles.includes("super_admin")');
  });

  it("shows a search dialog with accessible role choices and a permanently disabled final action", () => {
    expect(dialog).toContain("View as User");
    expect(dialog).toContain("Search users");
    expect(dialog).toContain('type="radio"');
    expect(dialog).toContain("aria-live=\"polite\"");
    expect(dialog).toContain("Enter at least 2 characters to search.");
    expect(dialog).toContain("No eligible users found.");
    expect(dialog).toContain("Users could not be loaded. Please try again.");
    expect(dialog).toContain("disabled className=");
    expect(dialog).toContain("View as User will be available after security setup is complete.");
  });

  it("enforces Super Admin and active-account authorization in the server action without session activation", () => {
    expect(searchAction).toContain('identity.roles.includes("super_admin")');
    expect(searchAction).toContain('identity.accountStage !== "active"');
    expect(searchAction).toContain('.eq("status", "active")');
    expect(searchAction).not.toMatch(/\.rpc\s*\(/);
    expect(searchAction).not.toContain("request_view_as_session");
    expect(searchAction).not.toContain("service_role");
  });

  it("keeps the future banner out of live navigation until Stage 3 provides a verified session", () => {
    expect(workspaceShell).not.toContain("ViewAsBanner");
  });
});
