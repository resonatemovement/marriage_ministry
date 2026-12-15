import "server-only";

import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";

import { PEOPLE_ADMIN_TOPIC, PEOPLE_TEAMS_INVALIDATION_EVENT } from "./realtime-contract";

const operationalTeamTypes = new Set(["campus_lead_team", "coach_team", "counselor_team"]);

export async function broadcastProfilePhotoInvalidation(profileId: string) {
  const supabase = createServiceRoleSupabaseClient();
  const topics = new Set([PEOPLE_ADMIN_TOPIC]);

  try {
    const [profileResult, membershipResult] = await Promise.all([
      supabase.from("profiles").select("campus_id").eq("id", profileId).maybeSingle(),
      supabase.from("group_members").select("group_id").eq("profile_id", profileId),
    ]);
    if (profileResult.error || membershipResult.error) throw new Error("Could not determine profile photo scopes.");

    const campusIds = new Set<string>();
    if (profileResult.data?.campus_id) campusIds.add(profileResult.data.campus_id);
    const groupIds = [...new Set((membershipResult.data ?? []).map((membership) => membership.group_id))];
    if (groupIds.length) {
      const { data: groups, error } = await supabase.from("groups").select("id,group_type,campus_id").in("id", groupIds);
      if (error) throw new Error("Could not determine profile photo team scopes.");
      for (const group of groups ?? []) {
        if (operationalTeamTypes.has(group.group_type)) topics.add(`people:team:${group.id}`);
        if (group.campus_id) campusIds.add(group.campus_id);
      }
    }
    for (const campusId of campusIds) topics.add(`people:campus:${campusId}`);
  } catch {
    // The Admin invalidation still proceeds if relationship lookup is unavailable.
    console.error("Could not determine all People & Teams scopes for a saved profile photo.");
  }

  let failed = false;
  await Promise.all([...topics].map(async (topic) => {
    const channel = supabase.channel(topic, { config: { private: true } });
    try {
      const result = await channel.httpSend(PEOPLE_TEAMS_INVALIDATION_EVENT, { changed: true });
      if (!result.success) failed = true;
    } catch {
      failed = true;
    } finally {
      try { await supabase.removeChannel(channel); } catch { failed = true; }
    }
  }));

  if (failed) console.error("A saved profile photo could not invalidate every People & Teams view.");
}
