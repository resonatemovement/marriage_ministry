export function parseEmailTestRecipientAllowlist(value: string | undefined) {
  if (!value || value.length > 2048) return [];
  const recipients = value.split(",").map((email) => email.trim().toLowerCase());
  if (recipients.length === 0 || recipients.length > 10 || recipients.some((email) => !isMailinatorAddress(email))) return [];
  return [...new Set(recipients)];
}

function isMailinatorAddress(email: string) {
  if (email.length > 254 || email !== email.trim()) return false;
  const at = email.lastIndexOf("@");
  if (at < 1 || at !== email.indexOf("@")) return false;
  const localPart = email.slice(0, at);
  const domain = email.slice(at + 1);
  return localPart.length <= 64
    && /^[a-z0-9._+-]+$/i.test(localPart)
    && !localPart.startsWith(".")
    && !localPart.endsWith(".")
    && !localPart.includes("..")
    && domain.toLowerCase() === "mailinator.com";
}
