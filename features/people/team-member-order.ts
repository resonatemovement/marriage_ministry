/** Staff seat order is persisted on invitations and memberships, never inferred from names or status. */
export function orderStaffMembers<T extends { member_position?: number | null; id?: string; profile_id?: string; invitation_id?: string; email?: unknown }>(members: readonly T[]): T[] {
  return [...members].sort((left, right) => {
    const a = left.member_position;
    const b = right.member_position;
    if (a != null && b != null && a !== b) return a - b;
    if (a != null && b == null) return -1;
    if (a == null && b != null) return 1;
    // Historical seats without reliable order remain unresolved. This key only makes their display stable.
    const aKey = left.id ?? left.profile_id ?? left.invitation_id ?? (typeof left.email === "string" ? left.email : "");
    const bKey = right.id ?? right.profile_id ?? right.invitation_id ?? (typeof right.email === "string" ? right.email : "");
    return aKey.localeCompare(bKey);
  });
}
