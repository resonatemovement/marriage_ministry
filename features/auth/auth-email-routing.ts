import "server-only";

import { currentEmailEnvironmentIdentity, routeEmailRecipients, type EmailEnvironmentIdentity } from "@/features/notifications/email-routing-policy";

export function authEmailRecipientAllowed(email: string, identity: EmailEnvironmentIdentity = currentEmailEnvironmentIdentity()) {
  const outcome = routeEmailRecipients(email, identity).outcome;
  return outcome === "allowlisted" || outcome === "production";
}
