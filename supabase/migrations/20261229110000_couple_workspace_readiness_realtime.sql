-- Couple Workspace readiness uses the existing per-partner assessment read model.
-- Publish only the rows needed to invalidate that read; existing RLS remains authoritative.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'assessment_case_schedules',
    'assessment_participant_assignments',
    'assessment_attempts'
  ] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;
