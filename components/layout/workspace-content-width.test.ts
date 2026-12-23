import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");

describe("workspace content width consistency", () => {
  it("uses the shared wide PageContainer for workspace and counseling case surfaces", () => {
    for (const path of [
      "features/couple-workspace/workspace.tsx",
      "features/couple-workspace/session-review.tsx",
      "features/couple-workspace/session-view.tsx",
      "features/couple-workspace/homework-participant.tsx",
      "features/counseling-sessions/oversight-case-detail.tsx",
      "features/counseling-sessions/couple-detail-page.tsx",
    ]) {
      expect(source(path), path).toContain('width="wide"');
    }
  });

  it("preserves intentionally narrow assessment and reading surfaces", () => {
    expect(source("app/workspace/assessments/page.tsx")).toContain('width="standard"');
    expect(source("features/assessments/couple-experience.tsx")).toContain('width="standard"');
    expect(source("features/counseling-sessions/submitted-homework-review-page.tsx")).toContain('width="wide"');
  });
});
