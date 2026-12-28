import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(?:[cm]?[jt]sx?)$/.test(entry.name) || /(?:\.test|\.spec)\.[cm]?[jt]sx?$/.test(entry.name) || entry.name.endsWith(".d.ts")) return [];
    return [path];
  });
}

const applicationSources = ["app", "features", "lib", "scripts"].flatMap(sourceFiles);
const sourceText = new Map(applicationSources.map((path) => [path, readFileSync(path, "utf8")]));
const readSource = (path: string) => sourceText.get(path) ?? readFileSync(path, "utf8");

describe("global email delivery architecture", () => {
  it("keeps the Resend message submission behind the shared provider adapter", () => {
    const directSubmissions = [...sourceText.entries()].flatMap(([path, source]) =>
      [...source.matchAll(/\.emails\.send\s*\(/g)].map(() => path));
    expect(directSubmissions).toEqual(["features/notifications/provider.ts"]);

    const resendSdkImports = [...sourceText.entries()].flatMap(([path, source]) =>
      /from\s+["']resend["']/.test(source) ? [path] : []);
    expect(resendSdkImports.sort()).toEqual([
      "app/api/webhooks/resend/route.ts",
      "features/notifications/meeting-notifications.ts",
      "features/notifications/provider.ts",
    ]);
    expect(readSource("app/api/webhooks/resend/route.ts")).toContain("webhooks.verify");
    expect(readSource("features/notifications/meeting-notifications.ts")).toContain("suppressions.get");
  });

  it("does not add alternative providers or test-sink routing", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const dependencyNames = Object.keys({ ...packageJson.dependencies, ...packageJson.devDependencies });
    expect(dependencyNames.filter((name) => /nodemailer|sendgrid|mailgun|postmark|client-ses|sesv2/i.test(name))).toEqual([]);

    const alternativeProviderImports = [...sourceText.entries()].flatMap(([path, source]) =>
      /from\s+["'](?:nodemailer|@sendgrid\/mail|mailgun\.js|postmark|@aws-sdk\/client-ses|@aws-sdk\/client-sesv2)["']/.test(source) ? [path] : []);
    expect(alternativeProviderImports).toEqual([]);

    const sinkReferences = [...sourceText.entries()].flatMap(([path, source]) =>
      /delivered@resend\.dev|_dev_sink|testSink|sinkRecipient/i.test(source) ? [path] : []);
    // The sole remaining marker is a read-only legacy-history indicator; it
    // does not participate in recipient routing or provider delivery.
    expect(sinkReferences).toEqual(["features/counseling-sessions/meeting-notification-status.tsx"]);
    expect(readSource("features/counseling-sessions/meeting-notification-status.tsx")).toContain("history.some(isDevSink)");
  });

  it("requires every email workflow to use the canonical routing boundary", () => {
    const providerSendCalls = [...sourceText.entries()].flatMap(([path, source]) =>
      /\.send\s*\(/g.test(source) ? [path] : []);
    expect(providerSendCalls.sort()).toEqual([
      "features/notifications/email-routing-policy.ts",
      "features/notifications/onboarding-reminders.ts",
      "features/notifications/provider.ts",
    ]);

    const routedFiles = [
      "features/notifications/delivery.ts",
      "features/notifications/onboarding-reminder-safety.ts",
      "features/notifications/meeting-notifications.ts",
      "features/notifications/homework-completion-delivery.ts",
      "features/intake-requests/email-notification-actions.ts",
    ];
    for (const path of routedFiles) expect(readSource(path)).toContain("deliverRoutedEmail");
    expect(readSource("features/notifications/intake-submitted.ts")).toContain("sendDeliveryAttempt(");
    expect(readSource("features/notifications/onboarding-reminders.ts")).toContain("createOnboardingReminderEmailProvider(");
    expect(readSource("features/notifications/email-routing-policy.ts")).toContain("const decision = routeEmailRecipients(message.to, identity)");
    expect(readSource("features/notifications/email-routing-policy.ts")).toContain("if (decision.outcome === \"blocked\")");
    expect(readSource("features/notifications/meeting-notifications.ts")).toContain("resendMeetingNotification(");
    expect(readSource("features/notifications/homework-completion-delivery.ts")).toContain("processHomeworkCompletionDevTestNotification(");
    expect(readSource("app/api/cron/onboarding-reminders/route.ts")).toContain("processOnboardingReminderEmails()");
    expect(readSource("app/api/cron/homework-completion-notifications/route.ts")).toContain("processHomeworkCompletionNotifications()");
    expect(readSource("app/api/dev/homework-completion-notifications/route.ts")).toContain("processHomeworkCompletionDevTestNotification(config)");
    expect(readSource("features/onboarding/management.ts")).toContain("processRequestedOnboardingReminder(data)");

    const migrationFiles = readdirSync("supabase/migrations", { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
      .map((entry) => join("supabase/migrations", entry.name));
    const databaseEmailTransports = migrationFiles.flatMap((path) =>
      /(?:net|extensions)\.http_(?:post|put|request)\s*\(|\bsend_email\s*\(/i.test(readFileSync(path, "utf8")) ? [path] : []);
    expect(databaseEmailTransports).toEqual([]);
    if (existsSync("supabase/functions")) {
      const edgeEmailTransports = sourceFiles("supabase/functions").flatMap((path) =>
        /\.emails\.send\s*\(|(?:nodemailer|sendgrid|mailgun|postmark)/i.test(readFileSync(path, "utf8")) ? [path] : []);
      expect(edgeEmailTransports).toEqual([]);
    }
  });

  it("preflights all application and controlled Auth email delivery", () => {
    const policy = readSource("features/auth/auth-email-routing.ts");
    expect(policy).toContain("routeEmailRecipients(email, identity).outcome");

    const passwordReset = readSource("features/auth/password-reset-actions.ts");
    expect(passwordReset.indexOf("authEmailRecipientAllowed(normalizedEmail)")).toBeLessThan(passwordReset.indexOf("resetPasswordForEmail"));
    const invitationDelivery = readSource("features/people/invitation-delivery.ts");
    const emailDeliveryCalls = [...invitationDelivery.matchAll(/resetPasswordForEmail\(/g)];
    expect(emailDeliveryCalls).toHaveLength(2);
    expect(invitationDelivery.match(/authEmailRecipientAllowed\(email\)/g)).toHaveLength(2);
    expect(invitationDelivery.indexOf("authEmailRecipientAllowed(newEmail)")).toBeLessThan(invitationDelivery.indexOf("generateLink({ type: \"recovery\""));

    const verifier = readSource("scripts/verify-invitation-delivery.ts");
    const verifierGuard = verifier.indexOf("routeEmailRecipients(email, routingIdentity).outcome !== \"allowlisted\"");
    expect(verifierGuard).toBeGreaterThan(-1);
    expect(verifierGuard).toBeLessThan(verifier.indexOf("admin.auth.admin.createUser"));
    expect(verifierGuard).toBeLessThan(verifier.indexOf("resetPasswordForEmail"));
    expect(readFileSync("package.json", "utf8")).toContain("node --conditions=react-server --experimental-strip-types --env-file=.env.local scripts/verify-invitation-delivery.ts");
  });
});
