import { createElement, type ImgHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({ default: ({ unoptimized, ...props }: Record<string, unknown>) => { void unoptimized; return createElement("img", props as ImgHTMLAttributes<HTMLImageElement>); } }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => createElement("a", props, children) }));

import { CounselingCaseOverview } from "./counseling-case-overview";

describe("CounselingCaseOverview", () => {
  it("uses one responsive summary structure with wrapped values and empty meeting states", () => {
    const html = renderToStaticMarkup(createElement(CounselingCaseOverview, {
      coupleName: "Alexandria McAllister & Jordan Christopher-Williams",
      partners: [{ id: "one", name: "Alexandria McAllister", photoUrl: null }, { id: "two", name: "Jordan Christopher-Williams", photoUrl: null }],
      eyebrow: "Counseling case",
      description: "Counseling Sessions and care details for this couple.",
      counselingStatus: "In Progress",
      currentSession: "Session 12: Building Trust and Practicing Communication Together",
      upcomingMeeting: "Not scheduled",
      partnerNames: "Alexandria McAllister & Jordan Christopher-Williams",
      currentSessionDetail: "Session 10 of 12",
    }));

    expect(html).toContain("Alexandria McAllister &amp; Jordan Christopher-Williams partner photos");
    expect(html).toContain("grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3");
    expect(html).toContain("Counseling Status");
    expect(html).toContain("Current Session");
    expect(html).toContain("Upcoming Meeting");
    expect(html).toContain("Not scheduled");
    expect(html).toContain("Alexandria McAllister &amp; Jordan Christopher-Williams");
    expect(html).toContain("break-words text-sm font-semibold text-text-primary");
    expect(html).toContain("Session 12: Building Trust and Practicing Communication Together");
  });

  it("preserves the optional role-authorized couple identity action", () => {
    const html = renderToStaticMarkup(createElement(CounselingCaseOverview, {
      coupleName: "Alex & Jordan", partners: [], eyebrow: "Counseling case", description: "Care details.",
      counselingStatus: "In Progress", currentSession: "Initial Meeting", upcomingMeeting: "Not scheduled", identityHref: "/workspace/contacts/case/couple",
    }));

    expect(html).toContain('href="/workspace/contacts/case/couple"');
    expect(html).toContain("Initial Meeting");
    expect(html).not.toContain("partner photos");
  });
});
