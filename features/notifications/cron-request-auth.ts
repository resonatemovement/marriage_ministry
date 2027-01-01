export type CronRequestEnvironment = Readonly<Record<string, string | undefined>>;

function configuredProjectRef(supabaseUrl: string | undefined): string | null {
  try {
    const url = new URL(supabaseUrl ?? "");
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) return null;
    return /^([a-z0-9]+)\.supabase\.co$/i.exec(url.hostname)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function isAuthorizedCronRequest(request: Request, environment: CronRequestEnvironment = process.env): boolean {
  const secret = environment.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return false;

  const suppliedProjectRef = request.headers.get("x-supabase-project-ref")?.trim();
  if (!suppliedProjectRef) return environment.CRON_REQUIRE_PROJECT_REF !== "true";

  const expectedProjectRef = configuredProjectRef(environment.NEXT_PUBLIC_SUPABASE_URL);
  return Boolean(expectedProjectRef && suppliedProjectRef === expectedProjectRef);
}
