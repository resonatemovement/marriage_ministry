import type { PeopleBreadcrumb } from "@/features/people/breadcrumbs";

export function intakeDetailHref(requestId: string, returnTo?: string) {
  return `/intake-requests/${requestId}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
}

export function intakeDetailBreadcrumbs(name: string, returnTo?: string): PeopleBreadcrumb[] {
  let path = "/intake-requests";
  if (returnTo && !returnTo.includes("#")) {
    try {
      const url = new URL(returnTo, "http://localhost");
      if (url.origin === "http://localhost" && (url.pathname === "/intake-requests" || url.pathname === "/dashboard" || /^\/people\/[0-9a-f-]{36}$/i.test(url.pathname))) path = `${url.pathname}${url.search}`;
    } catch { /* Use the Intake Requests default. */ }
  }
  if (path.startsWith("/people/")) {
    const url = new URL(path, "http://localhost");
    const listReturn = url.searchParams.get("returnTo");
    const listUrl = listReturn ? new URL(listReturn, "http://localhost") : null;
    const list = listUrl?.origin === "http://localhost" && listUrl.pathname === "/people" ? `${listUrl.pathname}${listUrl.search}` : "/people";
    return [{ label: "People & Teams", href: list }, { label: name, href: path }, { label: "Intake Request", current: true }];
  }
  return [{ label: path.startsWith("/dashboard") ? "Dashboard" : "Intake Requests", href: path }, { label: name, current: true }];
}
