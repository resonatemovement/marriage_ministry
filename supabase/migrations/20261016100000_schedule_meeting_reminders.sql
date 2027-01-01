-- Keep the scheduler extensions available, but do not provision environment-
-- specific HTTP jobs as part of schema initialization. Jobs are provisioned
-- explicitly after the matching application endpoint and credentials exist:
-- supabase/ops/provision_reminder_schedulers.sql
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
