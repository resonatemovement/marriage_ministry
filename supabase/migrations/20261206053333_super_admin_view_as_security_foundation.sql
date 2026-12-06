-- Stage 1 foundation only. No application role can execute these lifecycle
-- functions. Activation must remain unavailable until Stage 3 enforces
-- subject-scoped reads and denies writes across RLS, RPCs, Server Actions,
-- and page-load mutations.

create table private.super_admin_view_sessions (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid not null,
  subject_profile_id uuid not null,
  workspace text not null check (workspace in ('couple', 'counselor', 'coach', 'campus_lead')),
  status text not null default 'active'
    check (status in ('active', 'exited', 'expired', 'invalidated')),
  created_at timestamptz not null default clock_timestamp(),
  last_activity_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason is null or end_reason in (
    'actor_ineligible', 'subject_ineligible', 'idle_timeout', 'absolute_timeout', 'user_exit'
  )),
  constraint super_admin_view_session_absolute_limit check (
    absolute_expires_at = created_at + interval '60 minutes'
  ),
  constraint super_admin_view_session_idle_limit check (
    expires_at <= last_activity_at + interval '20 minutes'
    and expires_at <= absolute_expires_at
  ),
  constraint super_admin_view_session_terminal_state check (
    (status = 'active' and ended_at is null and end_reason is null)
    or (status <> 'active' and ended_at is not null and end_reason is not null)
  )
);

-- This partial unique index is the final concurrency-safe guard against two
-- active sessions for one actor. The private start function also takes an
-- actor-scoped transaction advisory lock before checking/inserting.
create unique index super_admin_view_one_active_session_per_actor_idx
  on private.super_admin_view_sessions (actor_profile_id)
  where status = 'active';
create index super_admin_view_sessions_subject_created_idx
  on private.super_admin_view_sessions (subject_profile_id, created_at desc);

create table private.super_admin_view_audit_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in (
    'session_started', 'session_exited', 'session_expired', 'session_invalidated',
    'start_denied', 'access_denied', 'sensitive_resource_viewed'
  )),
  actor_profile_id uuid,
  subject_profile_id uuid,
  session_id uuid,
  workspace text check (workspace is null or workspace in ('couple', 'counselor', 'coach', 'campus_lead')),
  result_code text check (result_code is null or result_code in (
    'started', 'exited', 'idle_timeout', 'absolute_timeout', 'actor_ineligible',
    'subject_ineligible', 'not_super_admin', 'invalid_workspace',
    'active_session_exists', 'session_not_found', 'session_inactive', 'unauthorized',
    'stage1_disabled'
  )),
  resource_type text check (resource_type is null or resource_type in (
    'profile', 'case', 'case_session', 'session_material', 'homework',
    'counselor_material', 'assessment_document', 'pdf'
  )),
  resource_id uuid,
  occurred_at timestamptz not null default clock_timestamp(),
  constraint super_admin_view_audit_resource_pair check (
    (resource_type is null) = (resource_id is null)
  )
);
create index super_admin_view_audit_actor_occurred_idx
  on private.super_admin_view_audit_events (actor_profile_id, occurred_at desc);
create index super_admin_view_audit_subject_occurred_idx
  on private.super_admin_view_audit_events (subject_profile_id, occurred_at desc);
create index super_admin_view_audit_occurred_idx
  on private.super_admin_view_audit_events (occurred_at);

alter table private.super_admin_view_sessions enable row level security;
alter table private.super_admin_view_sessions force row level security;
alter table private.super_admin_view_audit_events enable row level security;
alter table private.super_admin_view_audit_events force row level security;

-- No Data API/application table access, including service_role. Future access
-- must be through narrowly scoped, actor-checked functions after Stage 3.
revoke all on table private.super_admin_view_sessions from public, anon, authenticated, service_role;
revoke all on table private.super_admin_view_audit_events from public, anon, authenticated, service_role;
revoke all on sequence private.super_admin_view_audit_events_id_seq from public, anon, authenticated, service_role;

create policy super_admin_view_audit_super_admin_read
  on private.super_admin_view_audit_events for select to authenticated
  using ((select private.current_user_has_role(array['super_admin']::public.app_role[])));

create function private.view_as_actor_is_eligible(target_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles profile
    join public.profile_roles role_row on role_row.profile_id = profile.id
    where profile.id = target_actor_id
      and profile.status = 'active'
      and role_row.role = 'super_admin'::public.app_role
  );
$$;

create function private.view_as_subject_holds_workspace(target_subject_id uuid, target_workspace text)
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
    );
$$;

create function private.record_view_as_audit_event(
  target_event_type text,
  target_actor_id uuid,
  target_subject_id uuid,
  target_session_id uuid,
  target_workspace text,
  target_result_code text,
  target_resource_type text default null,
  target_resource_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Opportunistic 180-day retention cleanup; no scheduler or new service is
  -- introduced. Old events are pruned on the next security-audit write.
  delete from private.super_admin_view_audit_events
  where occurred_at < clock_timestamp() - interval '180 days';

  insert into private.super_admin_view_audit_events (
    event_type, actor_profile_id, subject_profile_id, session_id, workspace,
    result_code, resource_type, resource_id
  ) values (
    target_event_type, target_actor_id, target_subject_id, target_session_id,
    target_workspace, target_result_code, target_resource_type, target_resource_id
  );
end;
$$;

create function private.start_view_as_session(target_subject_id uuid, target_workspace text)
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
    elsif not private.view_as_subject_holds_workspace(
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

-- This is the only application-callable entry point in Stage 1. It records
-- attempted use but intentionally never calls the private start function.
-- Replace its behavior only after Stage 3 read/write enforcement is complete.
create function public.request_view_as_session(target_subject_id uuid, target_workspace text)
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
begin
  if actor_id is null or not private.view_as_actor_is_eligible(actor_id) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, safe_workspace, 'not_super_admin'
    );
    return jsonb_build_object('ok', false, 'code', 'not_available');
  end if;

  perform private.record_view_as_audit_event(
    'start_denied', actor_id, target_subject_id, null, safe_workspace, 'stage1_disabled'
  );
  return jsonb_build_object('ok', false, 'code', 'not_available');
end;
$$;

revoke all on function public.request_view_as_session(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.request_view_as_session(uuid, text) to authenticated;

create function private.validate_view_as_session(target_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  session_row private.super_admin_view_sessions%rowtype;
  current_time_value timestamptz;
  terminal_reason text;
begin
  select * into session_row
  from private.super_admin_view_sessions
  where id = target_session_id and actor_profile_id = actor_id
  for update;

  if not found then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'session_not_found'
    );
    return false;
  end if;

  if session_row.status <> 'active' then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, session_row.subject_profile_id, target_session_id,
      session_row.workspace, 'session_inactive'
    );
    return false;
  end if;

  current_time_value := clock_timestamp();

  if session_row.absolute_expires_at <= current_time_value then
    terminal_reason := 'absolute_timeout';
  elsif session_row.expires_at <= current_time_value then
    terminal_reason := 'idle_timeout';
  elsif not private.view_as_actor_is_eligible(actor_id) then
    terminal_reason := 'actor_ineligible';
  elsif not private.view_as_subject_holds_workspace(session_row.subject_profile_id, session_row.workspace) then
    terminal_reason := 'subject_ineligible';
  end if;

  if terminal_reason is not null then
    update private.super_admin_view_sessions
    set status = case when terminal_reason like '%timeout' then 'expired' else 'invalidated' end,
        ended_at = current_time_value,
        end_reason = terminal_reason
    where id = target_session_id;
    perform private.record_view_as_audit_event(
      case when terminal_reason like '%timeout' then 'session_expired' else 'session_invalidated' end,
      actor_id, session_row.subject_profile_id, target_session_id, session_row.workspace, terminal_reason
    );
    return false;
  end if;

  update private.super_admin_view_sessions
  set last_activity_at = current_time_value,
      expires_at = least(current_time_value + interval '20 minutes', absolute_expires_at)
  where id = target_session_id;
  return true;
end;
$$;

create function private.exit_view_as_session(target_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  session_row private.super_admin_view_sessions%rowtype;
  current_time_value timestamptz;
  terminal_reason text;
begin
  if actor_id is null or not private.view_as_actor_is_eligible(actor_id) then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'not_super_admin'
    );
    return false;
  end if;

  select * into session_row
  from private.super_admin_view_sessions
  where id = target_session_id and actor_profile_id = actor_id
  for update;

  if not found then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'session_not_found'
    );
    return false;
  end if;

  if session_row.status = 'active' then
    current_time_value := clock_timestamp();
    if session_row.absolute_expires_at <= current_time_value then
      terminal_reason := 'absolute_timeout';
    elsif session_row.expires_at <= current_time_value then
      terminal_reason := 'idle_timeout';
    end if;

    if terminal_reason is not null then
      update private.super_admin_view_sessions
      set status = 'expired', ended_at = current_time_value, end_reason = terminal_reason
      where id = target_session_id;
      perform private.record_view_as_audit_event(
        'session_expired', actor_id, session_row.subject_profile_id, target_session_id,
        session_row.workspace, terminal_reason
      );
    else
      update private.super_admin_view_sessions
      set status = 'exited', ended_at = current_time_value, end_reason = 'user_exit'
      where id = target_session_id;
      perform private.record_view_as_audit_event(
        'session_exited', actor_id, session_row.subject_profile_id, target_session_id,
        session_row.workspace, 'exited'
      );
    end if;
  end if;
  return true;
end;
$$;

create function private.invalidate_view_as_sessions_for_profile(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_row private.super_admin_view_sessions%rowtype;
  terminal_reason text;
  current_time_value timestamptz := clock_timestamp();
begin
  for session_row in
    select * from private.super_admin_view_sessions candidate
    where candidate.status = 'active'
      and (candidate.actor_profile_id = target_profile_id or candidate.subject_profile_id = target_profile_id)
    for update
  loop
    terminal_reason := null;
    if not private.view_as_actor_is_eligible(session_row.actor_profile_id) then
      terminal_reason := 'actor_ineligible';
    elsif not private.view_as_subject_holds_workspace(session_row.subject_profile_id, session_row.workspace) then
      terminal_reason := 'subject_ineligible';
    end if;

    if terminal_reason is not null then
      update private.super_admin_view_sessions
      set status = 'invalidated', ended_at = current_time_value, end_reason = terminal_reason
      where id = session_row.id;
      perform private.record_view_as_audit_event(
        'session_invalidated', session_row.actor_profile_id, session_row.subject_profile_id,
        session_row.id, session_row.workspace, terminal_reason
      );
    end if;
  end loop;
end;
$$;

create function private.invalidate_view_as_sessions_after_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.invalidate_view_as_sessions_for_profile(old.id);
  else
    perform private.invalidate_view_as_sessions_for_profile(new.id);
  end if;
  return null;
end;
$$;

create function private.invalidate_view_as_sessions_after_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.invalidate_view_as_sessions_for_profile(old.profile_id);
  else
    perform private.invalidate_view_as_sessions_for_profile(old.profile_id);
    if new.profile_id is distinct from old.profile_id then
      perform private.invalidate_view_as_sessions_for_profile(new.profile_id);
    end if;
  end if;
  return null;
end;
$$;

create trigger invalidate_view_as_sessions_after_profile_status_change
  after update of status on public.profiles
  for each row when (old.status is distinct from new.status)
  execute function private.invalidate_view_as_sessions_after_profile_change();
create trigger invalidate_view_as_sessions_after_profile_delete
  after delete on public.profiles
  for each row execute function private.invalidate_view_as_sessions_after_profile_change();
create trigger invalidate_view_as_sessions_after_role_delete
  after delete on public.profile_roles
  for each row execute function private.invalidate_view_as_sessions_after_role_change();
create trigger invalidate_view_as_sessions_after_role_update
  after update of profile_id, role on public.profile_roles
  for each row execute function private.invalidate_view_as_sessions_after_role_change();

-- Private schema usage exists for older internal helpers, so explicitly deny
-- execution of every new function to all application/API roles. Stage 3 may
-- add narrowly scoped wrappers only after complete read/write enforcement.
revoke all on function private.view_as_actor_is_eligible(uuid) from public, anon, authenticated, service_role;
revoke all on function private.view_as_subject_holds_workspace(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.record_view_as_audit_event(text, uuid, uuid, uuid, text, text, text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.start_view_as_session(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.validate_view_as_session(uuid) from public, anon, authenticated, service_role;
revoke all on function private.exit_view_as_session(uuid) from public, anon, authenticated, service_role;
revoke all on function private.invalidate_view_as_sessions_for_profile(uuid) from public, anon, authenticated, service_role;
revoke all on function private.invalidate_view_as_sessions_after_profile_change() from public, anon, authenticated, service_role;
revoke all on function private.invalidate_view_as_sessions_after_role_change() from public, anon, authenticated, service_role;
revoke all on function public.request_view_as_session(uuid, text) from public, anon, service_role;
