import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isDeleteConfirmation } from "./destructive-confirmation";

const dialog = readFileSync(join(process.cwd(), "components/shared/destructive-confirmation-dialog.tsx"), "utf8");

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
