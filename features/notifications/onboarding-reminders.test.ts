import { describe, expect, it } from "vitest";

import { ONBOARDING_REMINDER_LOGO_URL, renderOnboardingReminderEmail } from "./onboarding-reminder-template";

describe("onboarding reminder email", () => {
  it("uses the shared Resonate email layout with the branded profile completion button", () => {
    const message = renderOnboardingReminderEmail("synthetic@mailinator.com", "https://resonate.example/login");
    expect(ONBOARDING_REMINDER_LOGO_URL).toBe("https://marriage-ministry-dev.vercel.app/images/logo-email.png");
    expect(message.html).toContain(`src="${ONBOARDING_REMINDER_LOGO_URL}"`);
    expect(message.html).toContain('bgcolor="#f7f7f5"');
    expect(message.html).toContain("max-width:560px;background:#ffffff");
    expect(message.html).toContain("Arial,Helvetica,sans-serif");
    expect(message.html).toContain('width="48" height="51" alt="Resonate Marriage Ministry logo"');
    expect(message.html).toContain('bgcolor="#70452c"');
    expect(message.html).toContain('href="https://resonate.example/login"');
    expect(message.html).toContain(">Complete Your Profile</a>");
    expect(message.html).not.toContain("Sign in to Resonate</a>");
    expect(message.text).toContain("sign in to continue setup: https://resonate.example/login");
    expect(message.text).toContain("Resonate Marriage Ministry");
  });

  it("uses a generic sign-in link and contains no personal or invitation secrets", () => {
    const message = renderOnboardingReminderEmail("synthetic@mailinator.com", "https://resonate.example/login");
    expect(message.to).toBe("synthetic@mailinator.com");
    expect(message.subject).toBe("Continue setting up your Resonate account");
    expect(message.text).toContain("https://resonate.example/login");
    expect(message.html).toContain('href="https://resonate.example/login"');
    expect(message.text + message.html).not.toMatch(/partner|couple|password|token|invite[_-]?token|magic[_-]?link/i);
    expect(message.text + message.html).not.toMatch(/first|last|email address|another person/i);
    expect(message.tags).toEqual([{ name: "category", value: "onboarding_reminder" }]);
  });

  it("contains no counseling details or configured authentication secrets", () => {
    const message = renderOnboardingReminderEmail("synthetic@mailinator.com", "https://resonate.example/login");
    const content = `${message.subject}\n${message.text}\n${message.html}`.toLowerCase();
    expect(content).not.toMatch(/counseling|counselor|session|diagnosis|assessment|intake/);
    for (const secret of [process.env.SUPABASE_SECRET_KEY, process.env.RESEND_API_KEY]) {
      if (secret) expect(content).not.toContain(secret.toLowerCase());
    }
  });

  it("escapes a configured URL before including it in HTML", () => {
    const message = renderOnboardingReminderEmail("synthetic@mailinator.com", "https://resonate.example/login?a=one&b=two");
    expect(message.html).toContain("&amp;");
    expect(message.html).not.toContain("&b=two");
  });
});
