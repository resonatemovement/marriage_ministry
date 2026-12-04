import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const builder = readFileSync(join(process.cwd(), "features/homework/homework-builder-content.tsx"), "utf8");
const model = readFileSync(join(process.cwd(), "features/homework/homework-editor-model.ts"), "utf8");

describe("Homework Builder deletion confirmations", () => {
  it("uses the shared typed confirmation for draft pages and staged content blocks", () => {
    expect(builder.match(/<DestructiveConfirmationDialog/g)).toHaveLength(2);
    expect(builder).toContain('title="Delete Homework Page"');
    expect(builder).toContain('resourceLabel="PAGE TO DELETE"');
    expect(builder).toContain('confirmLabel="Delete Page"');
    expect(builder).toContain('title="Delete Homework block"');
    expect(builder).toContain("This removal is staged until you save the Homework authoring changes.");
  });

  it("retains model-level DELETE validation and reports historical Homework as protected", () => {
    expect(model).toContain("if (!isDeleteConfirmation(confirmation) || !state.pages.some((page) => page.id === pageId)) return state;");
    expect(builder).toContain("Published or assigned Homework and saved Couple responses remain protected.");
    expect(builder).toContain("homeworkEditor.deletePage(deletePageTarget, confirmation)");
  });
});
