export function noCasesGuidance(role: "coach" | "counselor" | "campus_lead", accepting?: boolean) {
  if (role === "campus_lead") return "There are no active counseling cases across your assigned campuses right now. Your teams and campus overview remain available above.";
  if (accepting === false) return `Your ${role === "coach" ? "Coach" : "Counselor"} Team is not currently accepting new Couple assignments. No active cases are available to display; your team and availability settings remain available here.`;
  if (role === "coach") return "No active counseling cases are available to display for your Coach Team. Your team is accepting new Couple assignments, and assigned cases will appear here.";
  return "No active counseling cases are available to display for your Counselor Team. Your team is accepting new Couple assignments, and assigned cases will appear here.";
}
