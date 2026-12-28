"use server";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnvironment } from "@/lib/supabase/env";
import { viewAsWriteBlockMessage } from "@/features/auth/view-as-context";
import { authEmailRecipientAllowed } from "@/features/auth/auth-email-routing";

import { requestPasswordReset } from "./password-reset";

export async function sendPasswordReset(email: string) {
  if (typeof email !== "string") return { status: "invalid" as const };
  // Keep the public reset response indistinguishable while suppressing email
  // delivery if this request carries an authenticated active View As session.
  if (await viewAsWriteBlockMessage()) return { status: "confirmation" as const };

  return requestPasswordReset(email, process.env.APP_URL, async (normalizedEmail, redirectTo) => {
    if (!authEmailRecipientAllowed(normalizedEmail)) throw new Error("Auth email delivery blocked by environment routing policy.");
    const { url, publishableKey } = getSupabaseEnvironment();
    const supabase = createClient(url, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
    if (error) throw error;
  });
}
