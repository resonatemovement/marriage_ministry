import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isDeleteConfirmation } from "./destructive-confirmation";

const dialog = readFileSync(join(process.cwd(), "components/shared/destructive-confirmation-dialog.tsx"), "utf8");
const sharedCallSites = [
  "features/session-builder/session-material-editor.tsx",
  "features/session-builder/counselor-material-editor.tsx",
  "features/homework/homework-builder-content.tsx",
  "features/resource-library/resource-detail-sheet.tsx",
].map((path) => readFileSync(join(process.cwd(), path), "utf8"));

describe("shared destructive confirmation dialog", () => {
  it("uses the accessible responsive Dialog primitive and supports resource-specific context", () => {
    expect(dialog).toContain("Dialog.Root modal open={open} onOpenChange={changeOpen}");
    expect(dialog).toContain("onOpenAutoFocus={focusFirstDialogTextField}");
    expect(dialog).toContain("aria-label={resourceLabel}");
    expect(dialog).toContain("{resourceName}");
    expect(dialog).toContain("{warning ?");
    expect(dialog).toContain("max-h-[90dvh]");
    expect(dialog).toContain("sm:w-[min(450px,calc(100vw-2rem))]");
    expect(dialog).toContain("flex-col-reverse justify-end gap-2 border-t border-border");
  });

  it("keeps the DELETE instruction inline on desktop and naturally wrappable on narrow screens", () => {
    expect(dialog).toContain('<label htmlFor={inputId} className="block text-sm font-semibold text-text-primary">');
    expect(dialog).toContain('<span className="mb-1.5 block sm:whitespace-nowrap">Type <span className="font-mono font-bold text-danger-strong">DELETE</span> to confirm</span>');
    expect(dialog).not.toContain('className="grid gap-1.5 text-sm font-semibold text-text-primary"');
  });

  it("uses compact shared spacing without shrinking the confirmation touch targets", () => {
    expect(dialog).toContain("px-4 py-3 pr-12 sm:px-5");
    expect(dialog).toContain("space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5");
    expect(dialog).toContain("bg-surface-muted/60 p-2.5");
    expect(dialog).toContain("border-t border-border px-4 py-3 sm:flex-row sm:px-4");
    expect(dialog).toContain("min-h-10 w-full rounded-md border");
    expect(dialog).toContain("min-h-10 w-full rounded-md bg-danger-strong");
  });

  it("is reused by all five standardized workflows", () => {
    const [sessionMaterial, counselorMaterial, homework, resourceLibrary] = sharedCallSites;
    expect(sessionMaterial.match(/<DestructiveConfirmationDialog\b/g)).toHaveLength(1);
    expect(counselorMaterial.match(/<DestructiveConfirmationDialog\b/g)).toHaveLength(1);
    expect(homework.match(/<DestructiveConfirmationDialog\b/g)).toHaveLength(2);
    expect(resourceLibrary.match(/<DestructiveConfirmationDialog\b/g)).toHaveLength(1);
  });

  it("requires exact uppercase DELETE, disables during pending work, and clears confirmation on close or resource change", () => {
    expect(isDeleteConfirmation("DELETE")).toBe(true);
    expect(isDeleteConfirmation("delete")).toBe(false);
    expect(isDeleteConfirmation("Delete")).toBe(false);
    expect(isDeleteConfirmation("DELETE ")).toBe(false);
    expect(dialog).toContain("!isDeleteConfirmation(confirmation) || pending");
    expect(dialog).toContain("setConfirmationState({ resourceName, value: \"\" })");
    expect(dialog).toContain("confirmationState.resourceName === resourceName ? confirmationState.value : \"\"");
  });

  it("keeps async deletion confirmation controlled by callers and exposes a stable pending label", () => {
    expect(dialog).toContain("onConfirm: (confirmation: string) => void | Promise<void>");
    expect(dialog).toContain("onClick={() => void onConfirm(confirmation)}");
    expect(dialog).toContain("{pending ? \"Working…\" : confirmLabel}");
    expect(dialog).toContain("if (pending && !next) return");
  });
});
