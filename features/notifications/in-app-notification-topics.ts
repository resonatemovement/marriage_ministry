export function inAppNotificationTopics({ roles, campusIds = [], profileId }: { roles: readonly string[]; campusIds?: readonly string[]; profileId?: string }) {
  const topics: string[] = [];
  if (roles.includes("admin") || roles.includes("super_admin")) {
    topics.push("people:admin");
  } else if (roles.includes("campus_lead")) {
    topics.push(...new Set(campusIds.filter(Boolean).map((campusId) => `people:campus:${campusId}`)));
  }
  if (profileId) topics.push(`people:notification:${profileId}`);
  return [...new Set(topics)];
}
