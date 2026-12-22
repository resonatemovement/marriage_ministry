import Link from "next/link";

import type { PeopleDetail } from "./detail-model";

export type PeopleBreadcrumb = { label: string; href?: string; current?: true };

export function peopleListHref(filter: string, search: string, caseStatus?: string | null, dashboardFilter?: { stage?: string; session?: string }, campusId?: string | null) {
  const params = new URLSearchParams();
  if (filter) params.set("filter", filter);
  if (search) params.set("q", search);
  if (caseStatus) params.set("caseStatus", caseStatus);
  if (dashboardFilter?.stage) params.set("workflowStage", dashboardFilter.stage);
  if (dashboardFilter?.session) params.set("workflowSession", dashboardFilter.session);
  if (campusId) params.set("campusId", campusId);
  const query = params.toString();
  return `/people${query ? `?${query}` : ""}`;
}

export function validatePeopleReturnTo(value: string | undefined) {
  if (!value || value.includes("#")) return "/people";
  try {
    const url = new URL(value, "http://localhost");
    return url.origin === "http://localhost" && url.pathname === "/people" ? `${url.pathname}${url.search}` : "/people";
  } catch {
    return "/people";
  }
}

export function parsePeopleTrail(value: string | undefined, recordId: string) {
  const ids = (value ?? "").split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const unique = ids.filter((id, index) => ids.indexOf(id) === index);
  return unique.filter((id) => id !== recordId).slice(-8);
}

export function peopleDetailHref(recordId: string, trail: string[]) {
  const next = [...trail.filter((id) => id !== recordId), recordId].slice(-8);
  return `/people/${recordId}?trail=${encodeURIComponent(next.join(","))}`;
}

export function peopleListDetailHref(recordId: string, returnTo: string) {
  return `/people/${recordId}?returnTo=${encodeURIComponent(returnTo)}`;
}

export function buildPeopleBreadcrumbs(detail: PeopleDetail, parents: PeopleDetail[], trail: string[], returnTo?: string) {
  const items: PeopleBreadcrumb[] = [{ label: "People & Teams", href: validatePeopleReturnTo(returnTo) }];
  parents.forEach((parent, index) => items.push({ label: parent.name, href: peopleDetailHref(parent.id, trail.slice(0, index)) }));
  items.push({ label: detail.name, current: true });
  return items;
}

export function PeopleBreadcrumbs({ items }: { items: PeopleBreadcrumb[] }) {
  return <nav aria-label="Breadcrumb" className="mb-4 min-w-0 overflow-hidden text-sm text-text-muted"><ol className="flex flex-wrap items-center gap-x-1 gap-y-1"><li><span className="sr-only">You are here: </span></li>{items.map((item, index) => <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1">{index > 0 ? <span aria-hidden="true" className="inline-flex min-w-5 justify-center">/</span> : null}{item.href ? <Link href={item.href} className="max-w-48 truncate text-brand-primary hover:underline sm:max-w-72">{item.label}</Link> : <span aria-current={item.current ? "page" : undefined} className={item.current ? "max-w-56 truncate font-medium text-text-primary sm:max-w-96" : "max-w-56 truncate text-text-muted sm:max-w-96"}>{item.label}</span>}</li>)}</ol></nav>;
}
