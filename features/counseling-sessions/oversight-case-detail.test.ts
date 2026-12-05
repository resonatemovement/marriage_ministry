import { createElement, type ImgHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props as ImgHTMLAttributes<HTMLImageElement>); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));

import { OversightCaseDetail } from "./oversight-case-detail";

const item = {
  teamId: "campus-team", teamName: "Campus Team", caseId: "case-1", coupleId: "couple-1",
  coupleName: "Alex & Jordan", caseStatus: "active", sessionProgress: "Session 2 of 6",
  nextMeetingAt: "2026-10-12T19:00:00.000Z", homeworkStatus: "In Progress",
};

describe("OversightCaseDetail", () => {
  it("uses the shared summary and keeps only distinct oversight progress details below it", () => {
    const html = renderToStaticMarkup(createElement(OversightCaseDetail, {
      item,
      identity: { coupleName: item.coupleName, partners: [
        { id: "partner-1", name: "Alex", photoUrl: null, gender: null },
        { id: "partner-2", name: "Jordan", photoUrl: null, gender: null },
      ] },
    }));

    expect(html).toContain("Counseling Status");
    expect(html).toContain("In Progress");
    expect(html).toContain("Current Session");
    expect(html).toContain("Upcoming Meeting");
    expect(html).toContain("Session 2 of 6");
    expect(html).toContain("Counselor of record");
    expect(html).not.toContain(">Next meeting</p>");
    expect(html.match(/>Counseling Status<\/p>/g) ?? []).toHaveLength(1);
  });
});
