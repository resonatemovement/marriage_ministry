-- Scheduler activation is environment-specific and intentionally occurs only
-- after schema initialization and endpoint/credential configuration. The
-- explicit provisioning SQL also installs the meeting reminder job:
-- supabase/ops/provision_reminder_schedulers.sql
select 1;
