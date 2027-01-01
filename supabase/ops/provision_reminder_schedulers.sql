-- Run manually only after confirming this Supabase project ref and configuring
-- Vault secrets: meeting_reminder_endpoint_url,
-- meeting_reminder_cron_secret, and meeting_reminder_project_ref.
-- The URL must target the matching Vercel project, whose reminder routes must
-- have CRON_REQUIRE_PROJECT_REF=true and a matching Supabase URL.
-- This is operational provisioning, not a migration. It replaces only the two
-- named reminder jobs and never prints decrypted values.
do $$
declare
  meeting_endpoint text;
  cron_secret text;
  project_ref text;
  onboarding_endpoint text;
begin
  select decrypted_secret into meeting_endpoint
  from vault.decrypted_secrets where name = 'meeting_reminder_endpoint_url';
  select decrypted_secret into cron_secret
  from vault.decrypted_secrets where name = 'meeting_reminder_cron_secret';
  select decrypted_secret into project_ref
  from vault.decrypted_secrets where name = 'meeting_reminder_project_ref';

  if meeting_endpoint is null or meeting_endpoint !~ '^https://[^/?#]+/api/cron/meeting-reminders$' then
    raise exception 'Meeting reminder endpoint must be a complete HTTPS cron URL';
  end if;
  if cron_secret is null or btrim(cron_secret) = '' then
    raise exception 'Meeting reminder cron credential is not configured';
  end if;
  if project_ref is null or project_ref !~ '^[a-z0-9]{20}$' then
    raise exception 'Meeting reminder project ref is not configured';
  end if;
  if project_ref = 'lctkqjjkhpyootwvttvj'
     and meeting_endpoint <> 'https://marriage-ministry-dev.vercel.app/api/cron/meeting-reminders' then
    raise exception 'DEV reminder endpoint does not match the approved DEV host';
  end if;
  if project_ref <> 'lctkqjjkhpyootwvttvj'
     and meeting_endpoint = 'https://marriage-ministry-dev.vercel.app/api/cron/meeting-reminders' then
    raise exception 'Non-DEV project cannot target the DEV reminder host';
  end if;

  onboarding_endpoint := replace(meeting_endpoint, '/api/cron/meeting-reminders', '/api/cron/onboarding-reminders');

  perform cron.unschedule(jobid)
  from cron.job
  where jobname in ('meeting-reminders-hourly', 'onboarding-reminders-hourly');

  perform cron.schedule(
    'meeting-reminders-hourly',
    '0 * * * *',
    format($job$
      select net.http_get(
        url := %L,
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'meeting_reminder_cron_secret'),
          'X-Supabase-Project-Ref', (select decrypted_secret from vault.decrypted_secrets where name = 'meeting_reminder_project_ref')
        ),
        timeout_milliseconds := 30000
      ) as request_id;
    $job$, meeting_endpoint)
  );
  perform cron.schedule(
    'onboarding-reminders-hourly',
    '0 * * * *',
    format($job$
      select net.http_get(
        url := %L,
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'meeting_reminder_cron_secret'),
          'X-Supabase-Project-Ref', (select decrypted_secret from vault.decrypted_secrets where name = 'meeting_reminder_project_ref')
        ),
        timeout_milliseconds := 30000
      ) as request_id;
    $job$, onboarding_endpoint)
  );
end;
$$;
