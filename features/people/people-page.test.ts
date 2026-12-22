import { createElement } from "react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/people", useSearchParams: () => new URLSearchParams("filter=couples&campusId=campus-a") }));
vi.mock("@/components/ui/popover", () => ({ Popover: ({ children }: { children: ReactNode }) => createElement("div", null, children), PopoverTrigger: ({ children }: { children: ReactNode }) => children, PopoverContent: ({ children }: { children: ReactNode }) => createElement("aside", null, children) }));

import { PeoplePage } from "./people-page";
import type { PeopleRecord } from "./types";

const record: PeopleRecord = {
  id: "couple-id",
  name: "Jordan Lee & Casey Lee",
  type: "couples",
  roles: ["couple"],
  campus: "Fremont",
  status: "Unassigned · Interviewed",
  caseStatus: "interviewed",
  assignedTo: null,
  active: true,
  unassigned: true,
  updatedAt: "2026-11-01T00:00:00Z",
  searchText: "jordan lee casey lee",
  couplePartners: [{ id: "partner-one", name: "Jordan Lee", photoUrl: "https://photos.example.test/jordan" }],
};

describe("Admin filtered Couple list", () => {
  it("renders compact team rows with Last Updated and leaves member details to team pages", () => {
    const markup = renderToStaticMarkup(createElement(PeoplePage, { records: [{ ...record, id: "team-1", name: "Jordan Lee & Casey Lee", type: "coaches", roles: ["coach"], campusStaffMembers: [{ id: "member", name: "Jordan Lee", email: "private@example.test", phone: "555", photoUrl: "https://photos.example.test/member", accountStatus: "active; onboarding complete" }] }], filter: "coaches", search: "", returnTo: "/people" }));
    expect(markup).toContain("Last Updated");
    expect(markup).not.toContain("private@example.test");
    expect(markup).not.toContain("onboarding complete");
    expect(markup).not.toContain('alt="Jordan Lee profile"');
  });
  it("preserves the selected filter in search, status navigation, and Couple details", () => {
    const markup = renderToStaticMarkup(createElement(PeoplePage, {
      records: [record], filter: "couples", search: "Jordan", caseListStatus: "unassigned",
      returnTo: "/people?filter=couples&q=Jordan&caseStatus=unassigned",
    }));

    expect(markup).toContain("Back to Dashboard");
    expect(markup).toContain('href="/dashboard"');
    expect(markup).toContain('name="caseStatus" value="unassigned"');
    expect(markup).toContain('aria-label="Clear search couples"');
    expect(markup).toContain('type="button" aria-label="Clear search couples"');
    expect(markup).toContain('>Search</button>');
    expect(markup).toContain('aria-label="Couple status filters"');
    expect(markup).toContain('href="/people?filter=couples&amp;q=Jordan&amp;caseStatus=unassigned" aria-current="page"');
    expect(markup).toContain('href="/people?filter=couples&amp;q=Jordan&amp;caseStatus=interviewed"');
    expect(markup).toContain('href="/people/couple-id?returnTo=');
    expect(markup).toContain("Unassigned · Interviewed");
    expect(markup).toContain("https://photos.example.test/jordan");
  });

  it("shows an explicit empty state for a zero-result status filter", () => {
    const markup = renderToStaticMarkup(createElement(PeoplePage, {
      records: [], filter: "couples", search: "", caseListStatus: "pending_final", returnTo: "/people?filter=couples&caseStatus=pending_final",
    }));
    expect(markup).toContain("No matching Couples");
    expect(markup).toContain("active Couple records for this filter");
    expect(markup).not.toContain('aria-label="Clear search couples"');
  });

  it("keeps campus selection inside the shared filters and across role and status links", () => {
    const markup = renderToStaticMarkup(createElement(PeoplePage, {
      records: [record], filter: "couples", search: "", caseListStatus: "active", returnTo: "/people?filter=couples&caseStatus=active&campusId=campus-a",
      selectedCampusId: "campus-a", campuses: [{ id: "campus-a", name: "Fremont" }],
    }));
    expect(markup).toContain('aria-label="Campus filter"');
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('name="campusId" value="campus-a"');
    expect(markup).toContain('href="/people?filter=couples&amp;caseStatus=unassigned&amp;campusId=campus-a"');
  });

  it("keeps the shared Campus filter visible for single- and multi-campus Leads", () => {
    const singleCampus = renderToStaticMarkup(createElement(PeoplePage, { records: [], filter: "all", search: "", returnTo: "/people", campusScope: true, campuses: [{ id: "campus-a", name: "Fremont" }] }));
    const multipleCampuses = renderToStaticMarkup(createElement(PeoplePage, { records: [], filter: "all", search: "", returnTo: "/people", campusScope: true, campuses: [{ id: "campus-a", name: "Fremont" }, { id: "campus-b", name: "Oakland" }] }));
    expect(singleCampus).toContain('aria-label="Campus filter"');
    expect(multipleCampuses).toContain('aria-label="Campus filter"');
  });

  it("places privacy-safe Campus Oversight details in a compact action popover", () => {
    const markup = renderToStaticMarkup(createElement(PeoplePage, {
      records: [{ ...record, campusOversight: { ministryStage: "counseling", sessionProgress: "Session 1 of 6", outcome: null, meetingStatus: "scheduled", meetingStartsAt: "2026-12-20T10:00:00Z", homework: { assigned: true, submitted: 1, participants: 2 }, assessment: { assigned: 2, submitted: 1 } } }],
      filter: "couples", search: "", returnTo: "/people?filter=couples", campusScope: true, campusOversightList: true,
    }));
    expect(markup).toContain('aria-label="View Campus Oversight for Jordan Lee &amp; Casey Lee"');
    expect(markup).not.toContain('<th class="whitespace-nowrap px-5 py-3 font-medium">Campus Oversight</th>');
    expect(markup).toContain("Homework completion");
    expect(markup).toContain("Assessment completion");
    expect(markup).toContain("Stage");
    expect(markup).toContain("Progress");
    expect(markup).toContain("Meeting");
    expect(markup).toContain('class="px-5 py-4 align-middle"><div class="flex items-center justify-start gap-2"');
    expect(markup).toContain('class="rounded-sm py-1 text-sm font-medium text-brand-primary hover:underline"');
  });
});
