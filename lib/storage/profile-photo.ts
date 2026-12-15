import "server-only";

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

export async function getProfilePhotoUrl(path: string | null) {
  if (!path || !process.env.SUPABASE_SECRET_KEY) return null;
  const { url } = getSupabaseEnvironment();
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data } = await admin.storage.from("profile-photos").createSignedUrl(path, 3600);
  if (!data?.signedUrl) return null;
  const signedUrl = new URL(data.signedUrl);
  signedUrl.searchParams.set("v", randomUUID());
  return signedUrl.toString();
}
