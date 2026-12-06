-- Stage 3A foundation: prevent database writes from an authenticated actor
-- while a database-verified View As session is active. The activation gate
-- remains disabled; this migration does not create a session or switch reads.

create or replace function private.view_as_subject_holds_workspace(
  target_subject_id uuid,
  target_workspace text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_workspace in ('couple', 'counselor', 'coach', 'campus_lead')
    and exists (
      select 1
      from public.profiles profile
      join public.profile_roles role_row on role_row.profile_id = profile.id
      where profile.id = target_subject_id
        and profile.status = 'active'
        and role_row.role::text = target_workspace
    )
    and not exists (
      select 1
      from public.profile_roles privileged_role
      where privileged_role.profile_id = target_subject_id
        and privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
    );
$$;

alter table private.super_admin_view_sessions
  add constraint super_admin_view_session_not_self
  check (actor_profile_id <> subject_profile_id);

-- Preserve the Stage 1 lifecycle behavior while adding database-enforced
-- self-selection rejection. This private function remains unavailable to
-- every application role.
create or replace function private.start_view_as_session(target_subject_id uuid, target_workspace text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  safe_workspace text := case
    when target_workspace in ('couple', 'counselor', 'coach', 'campus_lead') then target_workspace
    else null
  end;
  existing_session private.super_admin_view_sessions%rowtype;
  new_session_id uuid;
  current_time_value timestamptz;
  terminal_reason text;
begin
  if actor_id is null or not private.view_as_actor_is_eligible(actor_id) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, safe_workspace, 'not_super_admin'
    );
    return jsonb_build_object('ok', false, 'code', 'not_super_admin');
  end if;

  if target_workspace is null
    or target_workspace not in ('couple', 'counselor', 'coach', 'campus_lead') then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, safe_workspace, 'invalid_workspace'
    );
    return jsonb_build_object('ok', false, 'code', 'invalid_workspace');
  end if;

  if target_subject_id is null
    or target_subject_id = actor_id
    or not private.view_as_subject_holds_workspace(target_subject_id, target_workspace) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, target_workspace, 'subject_ineligible'
    );
    return jsonb_build_object('ok', false, 'code', 'subject_ineligible');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('view_as:' || actor_id::text));
  current_time_value := clock_timestamp();

  for existing_session in
    select * from private.super_admin_view_sessions session_row
    where session_row.actor_profile_id = actor_id and session_row.status = 'active'
    for update
  loop
    terminal_reason := null;
    if existing_session.absolute_expires_at <= current_time_value then
      terminal_reason := 'absolute_timeout';
    elsif existing_session.expires_at <= current_time_value then
      terminal_reason := 'idle_timeout';
    elsif not private.view_as_actor_is_eligible(existing_session.actor_profile_id) then
      terminal_reason := 'actor_ineligible';
    elsif existing_session.subject_profile_id = actor_id
      or not private.view_as_subject_holds_workspace(
        existing_session.subject_profile_id, existing_session.workspace
      ) then
      terminal_reason := 'subject_ineligible';
    end if;

    if terminal_reason is not null then
      update private.super_admin_view_sessions
      set status = case when terminal_reason like '%timeout' then 'expired' else 'invalidated' end,
          ended_at = current_time_value,
          end_reason = terminal_reason
      where id = existing_session.id;
      perform private.record_view_as_audit_event(
        case when terminal_reason like '%timeout' then 'session_expired' else 'session_invalidated' end,
        actor_id, existing_session.subject_profile_id, existing_session.id,
        existing_session.workspace, terminal_reason
      );
    end if;
  end loop;

  if exists (
    select 1 from private.super_admin_view_sessions session_row
    where session_row.actor_profile_id = actor_id and session_row.status = 'active'
  ) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, target_workspace, 'active_session_exists'
    );
    return jsonb_build_object('ok', false, 'code', 'active_session_exists');
  end if;

  insert into private.super_admin_view_sessions (
    actor_profile_id, subject_profile_id, workspace, created_at, last_activity_at,
    expires_at, absolute_expires_at
  ) values (
    actor_id, target_subject_id, target_workspace, current_time_value, current_time_value,
    current_time_value + interval '20 minutes', current_time_value + interval '60 minutes'
  ) returning id into new_session_id;

  perform private.record_view_as_audit_event(
    'session_started', actor_id, target_subject_id, new_session_id, target_workspace, 'started'
  );
  return jsonb_build_object('ok', true, 'session_id', new_session_id);
end;
$$;

create or replace function private.view_as_write_is_blocked()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.super_admin_view_sessions session_row
    where session_row.actor_profile_id = (select auth.uid())
      and session_row.status = 'active'
      and session_row.expires_at > pg_catalog.clock_timestamp()
      and session_row.absolute_expires_at > pg_catalog.clock_timestamp()
  );
$$;

create or replace function private.reject_view_as_application_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  -- Serialize ordinary writes with the private start operation so activation
  -- cannot race past this check. Session activation remains unavailable.
  if actor_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('view_as:' || actor_id::text));
  end if;

  if private.view_as_write_is_blocked() then
    raise exception using
      errcode = '42501',
      message = 'Application changes are disabled while viewing as another user.';
  end if;

  if tg_op = 'TRUNCATE' then return null; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function private.get_current_view_as_context()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  session_id uuid;
  session_row private.super_admin_view_sessions%rowtype;
begin
  if actor_id is null or not private.view_as_actor_is_eligible(actor_id) then return null; end if;

  select id into session_id
  from private.super_admin_view_sessions
  where actor_profile_id = actor_id and status = 'active'
  order by created_at desc
  limit 1;

  if session_id is null or not private.validate_view_as_session(session_id) then return null; end if;

  select * into session_row
  from private.super_admin_view_sessions
  where id = session_id and actor_profile_id = actor_id and status = 'active';
  if not found then return null; end if;

  return pg_catalog.jsonb_build_object(
    'actorProfileId', session_row.actor_profile_id,
    'subjectProfileId', session_row.subject_profile_id,
    'workspace', session_row.workspace,
    'readOnly', true,
    'expiresAt', session_row.expires_at
  );
end;
$$;

create or replace function public.get_current_view_as_context()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.get_current_view_as_context();
$$;

create or replace function public.assert_view_as_writes_allowed()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  session_id uuid;
begin
  if actor_id is null or not private.view_as_actor_is_eligible(actor_id) then return; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('view_as:' || actor_id::text));

  select id into session_id
  from private.super_admin_view_sessions
  where actor_profile_id = actor_id and status = 'active'
  order by created_at desc
  limit 1;

  if session_id is not null and private.validate_view_as_session(session_id) then
    raise exception using
      errcode = '42501',
      message = 'Application changes are disabled while viewing as another user.';
  end if;
end;
$$;

-- PostgreSQL triggers are the authoritative guard for direct PostgREST DML
-- and writes made inside SECURITY DEFINER RPCs. RLS remains unchanged and
-- continues to decide which rows may be touched outside View As.
do $$
declare
  target_table record;
begin
  for target_table in
    select namespace.nspname as schema_name, relation.relname as table_name
    from pg_catalog.pg_class relation
    join pg_catalog.pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind in ('r', 'p')
      -- A trigger created on a partitioned parent is cloned onto its
      -- partitions. Attach once at the root; PostgreSQL propagates it safely.
      and not exists (
        select 1
        from pg_catalog.pg_inherits inheritance
        where inheritance.inhrelid = relation.oid
      )
  loop
    execute pg_catalog.format(
      'drop trigger if exists aaa_view_as_read_only on %I.%I',
      target_table.schema_name, target_table.table_name
    );
    execute pg_catalog.format(
      'create trigger aaa_view_as_read_only before insert or update or delete on %I.%I for each row execute function private.reject_view_as_application_mutation()',
      target_table.schema_name, target_table.table_name
    );
    execute pg_catalog.format(
      'drop trigger if exists aaa_view_as_truncate on %I.%I',
      target_table.schema_name, target_table.table_name
    );
    execute pg_catalog.format(
      'create trigger aaa_view_as_truncate before truncate on %I.%I for each statement execute function private.reject_view_as_application_mutation()',
      target_table.schema_name, target_table.table_name
    );
  end loop;

  -- Supabase Storage is outside public; guard authenticated object writes too.
  if pg_catalog.to_regclass('storage.objects') is not null then
    drop trigger if exists aaa_view_as_read_only on storage.objects;
    create trigger aaa_view_as_read_only
      before insert or update or delete on storage.objects
      for each row execute function private.reject_view_as_application_mutation();
    drop trigger if exists aaa_view_as_truncate on storage.objects;
    create trigger aaa_view_as_truncate
      before truncate on storage.objects
      for each statement execute function private.reject_view_as_application_mutation();
  end if;
end;
$$;

revoke all on function private.view_as_write_is_blocked() from public, anon, authenticated, service_role;
revoke all on function private.reject_view_as_application_mutation() from public, anon, authenticated, service_role;
revoke all on function private.get_current_view_as_context() from public, anon, authenticated, service_role;
revoke all on function private.start_view_as_session(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.get_current_view_as_context() from public, anon, service_role;
grant execute on function public.get_current_view_as_context() to authenticated;
revoke all on function public.assert_view_as_writes_allowed() from public, anon, service_role;
grant execute on function public.assert_view_as_writes_allowed() to authenticated;

comment on function private.reject_view_as_application_mutation() is
  'Rejects authenticated application DML while the real actor has an active database-verified View As session.';
comment on function public.assert_view_as_writes_allowed() is
  'Narrow authenticated preflight for server actions before privileged writes or external side effects; table triggers remain authoritative.';
