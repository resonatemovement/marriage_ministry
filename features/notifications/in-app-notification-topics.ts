export function inAppNotificationTopics({ roles, campusIds = [] }: { roles: readonly string[]; campusIds?: readonly string[] }) {
  if (roles.includes("admin") || roles.includes("super_admin")) return ["people:admin"];
  if (!roles.includes("campus_lead")) return [];
  return [...new Set(campusIds.filter(Boolean).map((campusId) => `people:campus:${campusId}`))];
}
