import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/navigation/workspace-shell";
import { ProfileEdit } from "@/features/onboarding/profile-edit";
import { requireDefaultWorkspace } from "@/lib/auth/session";
import { getProfilePhotoUrl } from "@/lib/storage/profile-photo";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { createServerSupabaseClient } from "@/lib/supabase/server";

import { PageContainer } from "@/components/layout/page-container";

export default async function ProfileRoute() {
  const { identity, workspace } = await requireDefaultWorkspace("/profile");
  const supabase = identity.isImpersonating ? createServiceRoleSupabaseClient() : await createServerSupabaseClient();
  const { data: rawProfile } = await supabase.from("profiles")
    .select("id,first_name,last_name,email,phone,photo_path,campus:campuses(name),status")
    .eq("id", identity.id)
    .maybeSingle();
  const profile = rawProfile as unknown as {
    id: string; first_name: string; last_name: string; email: string | null; phone: string | null;
    photo_path: string | null; status: string; campus: { name: string } | null;
  } | null;
  if (!profile || profile.status !== "active") redirect("/workspace");
  const photoUrl = await getProfilePhotoUrl(profile.photo_path);

  return <WorkspaceShell workspace={workspace} activeHref="/profile" identity={identity}>
    <PageContainer className="max-w-6xl">
      <h1 className="font-heading text-3xl font-bold text-text-primary">My profile</h1>
      <p className="mt-2 text-sm text-text-muted">
        {identity.isImpersonating ? "Profile details are shown in read-only impersonation mode." : "Update your name, phone, and required photo. Email and campus are managed by Resonate."}
      </p>
      <div className="mt-6">{identity.isImpersonating
        ? <section className="rounded-lg border border-border bg-surface p-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <ProfileFact label="Name" value={`${profile.first_name} ${profile.last_name}`} />
            <ProfileFact label="Phone" value={profile.phone || "Not provided"} />
            <ProfileFact label="Email" value={profile.email || "Not provided"} />
            <ProfileFact label="Campus" value={profile.campus?.name ?? "Campus not assigned"} />
            <ProfileFact label="Profile photo" value={photoUrl ? "Available" : "Not provided"} />
          </dl>
        </section>
        : <ProfileEdit profileId={profile.id} firstName={profile.first_name} lastName={profile.last_name} phone={profile.phone ?? ""} email={profile.email ?? "Not provided"} campus={profile.campus?.name ?? "Campus not assigned"} hasPhoto={Boolean(profile.photo_path)} photoUrl={photoUrl} />}
      </div>
    </PageContainer>
  </WorkspaceShell>;
}

function ProfileFact({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</dt><dd className="mt-1 text-text-primary">{value}</dd></div>;
}
