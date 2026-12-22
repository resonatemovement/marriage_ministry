import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { IntakeRequestQueue } from "@/features/intake-requests/intake-pages";
import { getIntakeRequestQueue } from "@/features/intake-requests/queries";
import { requireOneOfWorkspaces } from "@/lib/auth/session";
import { isIntakeStatusAvailableInView } from "@/features/intake-requests/model";
import { getCampusList } from "@/features/settings/campus-queries";
import { getCampusLeadCampusIds } from "@/features/campus-lead/oversight-queries";
import { cookies } from "next/headers";

export default async function IntakeRequestsRoute({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; view?: string; campusId?: string }> }) {
  const [identity, params, cookieStore] = await Promise.all([requireOneOfWorkspaces(["admin", "campus_lead"], "/intake-requests"), searchParams, cookies()]);
  const view = params.view === "added" || params.view === "all" ? params.view : "open";
  const status = params.status && isIntakeStatusAvailableInView(params.status, view) ? params.status : undefined;
  const requestedCampusId = params.campusId ?? cookieStore.get("resonate-campus-filter")?.value ?? null;
  const campusIds = identity.workspaces.includes("admin")
    ? (await getCampusList()).filter(({ active }) => active).map(({ id }) => id)
    : await getCampusLeadCampusIds();
  const selectedCampusIds = requestedCampusId ? campusIds.includes(requestedCampusId) ? [requestedCampusId] : [] : campusIds;
  const result = await getIntakeRequestQueue({ search: params.q, status, view, campusIds: selectedCampusIds });
  const listParams = new URLSearchParams();
  if (params.q) listParams.set("q", params.q);
  if (params.status) listParams.set("status", params.status);
  if (params.view) listParams.set("view", params.view);
  if (requestedCampusId && campusIds.includes(requestedCampusId)) listParams.set("campusId", requestedCampusId);
  const returnTo = `/intake-requests${listParams.size ? `?${listParams}` : ""}`;
  return <WorkspaceShell workspace={identity.workspaces.includes("admin") ? "admin" : "campus_lead"} activeHref="/intake-requests" identity={identity}><IntakeRequestQueue returnTo={returnTo} requests={result.requests} error={result.error} search={params.q} status={status} view={view} /></WorkspaceShell>;
}
