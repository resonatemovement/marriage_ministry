import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { canReadSharedDashboard } from "./data";
import { getRequestIdentity } from "@/lib/auth/request-identity";
import { getCurrentCampusLeadTeamScope } from "@/features/counseling-sessions/workspace-queries";
import { mapDashboardAvailabilityTeams, type DashboardAvailabilityTeam } from "./team-availability";
import { getOperationalTeamDisplayNames } from "@/features/people/team-display-name-queries";

export type DashboardTeamAvailabilityResult = {
  teams: DashboardAvailabilityTeam[] | null;
  error: "unauthorized" | "unavailable" | null;
};

export async function getDashboardTeamAvailability(): Promise<DashboardTeamAvailabilityResult> {
  if ((await getRequestIdentity())?.isImpersonating) {
    const scope = await getCurrentCampusLeadTeamScope();
    const allowed = new Set([...scope.ownTeamIds, ...scope.coachTeamIds, ...scope.counselorTeamIds]);
    if (!scope.ownTeamIds.length) return { teams: null, error: "unauthorized" };
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("get_dashboard_team_availability");
    if (error || !Array.isArray(data)) return { teams: null, error: "unavailable" };
    const scopedTeams = mapDashboardAvailabilityTeams(data).filter((team) => allowed.has(team.id));
    const names = await getOperationalTeamDisplayNames(supabase, scopedTeams.map((team) => team.id));
    if (!names) return { teams: null, error: "unavailable" };
    return { teams: mapDashboardAvailabilityTeams(data, names).filter((team) => allowed.has(team.id)), error: null };
  }
  const supabase = await createServerSupabaseClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const profileId = claims?.claims?.sub;
  if (claimsError || typeof profileId !== "string") return { teams: null, error: "unauthorized" };

  const [{ data: profile, error: profileError }, { data: roleRows, error: roleError }] = await Promise.all([
    supabase.from("profiles").select("status").eq("id", profileId).maybeSingle(),
    supabase.from("profile_roles").select("role").eq("profile_id", profileId),
  ]);
  if (profileError || roleError) return { teams: null, error: "unavailable" };
  const roles = roleRows?.map(({ role }) => role) ?? [];
  if (profile?.status !== "active" || !canReadSharedDashboard(roles)) return { teams: null, error: "unauthorized" };

  const { data, error } = await supabase.rpc("get_dashboard_team_availability");
  if (error || !Array.isArray(data)) return { teams: null, error: "unavailable" };

  const rpcTeams = mapDashboardAvailabilityTeams(data);
  const names = await getOperationalTeamDisplayNames(supabase, rpcTeams.map((team) => team.id));
  if (!names) return { teams: null, error: "unavailable" };
  const teams = mapDashboardAvailabilityTeams(data, names);
  return { teams, error: null };
}
