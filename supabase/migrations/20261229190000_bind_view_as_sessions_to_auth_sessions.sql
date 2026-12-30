-- Bind database View As state to the authenticated Supabase session. The
-- application cookie remains signed, while all effective database reads use
-- the matching private session and the current JWT session_id.

alter table private.super_admin_view_sessions
  add column actor_auth_session_id uuid;

alter table private.super_admin_view_sessions
  drop constraint super_admin_view_sessions_end_reason_check,
  add constraint super_admin_view_sessions_end_reason_check check (
    end_reason is null or end_reason in (
      'actor_ineligible', 'subject_ineligible', 'idle_timeout', 'absolute_timeout',
      'user_exit', 'user_switch', 'auth_session_binding_required'
    )
  );

alter table private.super_admin_view_audit_events
  drop constraint super_admin_view_audit_events_result_code_check,
  add constraint super_admin_view_audit_events_result_code_check check (
    result_code is null or result_code in (
      'started', 'exited', 'idle_timeout', 'absolute_timeout', 'actor_ineligible',
      'subject_ineligible', 'not_super_admin', 'invalid_workspace',
      'active_session_exists', 'session_not_found', 'session_inactive', 'unauthorized',
      'stage1_disabled', 'actor_or_auth_session_unavailable',
      'session_not_found_for_auth_session', 'not_super_admin_or_auth_session',
      'auth_session_binding_required', 'user_switch', 'user_exit'
    )
  );

-- Historical active rows cannot safely be attributed to a particular Auth
-- session. Terminate them before enabling the stricter active-row invariant.
with ended as (
  update private.super_admin_view_sessions
  set status = 'invalidated',
      ended_at = clock_timestamp(),
      end_reason = 'auth_session_binding_required'
  where status = 'active' and actor_auth_session_id is null
  returning id, actor_profile_id, subject_profile_id, workspace
)
insert into private.super_admin_view_audit_events (
  event_type, actor_profile_id, subject_profile_id, session_id, workspace, result_code
)
select 'session_invalidated', actor_profile_id, subject_profile_id, id, workspace,
  'auth_session_binding_required'
from ended;

alter table private.super_admin_view_sessions
  add constraint super_admin_view_session_active_auth_binding check (
    status <> 'active' or actor_auth_session_id is not null
  );

drop index private.super_admin_view_one_active_session_per_actor_idx;
create unique index super_admin_view_one_active_session_per_auth_session_idx
  on private.super_admin_view_sessions (actor_profile_id, actor_auth_session_id)
  where status = 'active';

create or replace function private.start_view_as_session(target_subject_id uuid, target_workspace text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  safe_workspace text := case
    when target_workspace in ('couple', 'counselor', 'coach', 'campus_lead') then target_workspace
    else null
  end;
  existing_session private.super_admin_view_sessions%rowtype;
  new_session_id uuid;
  current_time_value timestamptz;
  terminal_reason text;
begin
  if actor_id is null or auth_session_id is null or not private.view_as_actor_is_eligible(actor_id) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, safe_workspace, 'actor_or_auth_session_unavailable'
    );
    return jsonb_build_object('ok', false, 'code', 'not_available');
  end if;

  if safe_workspace is null then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, null, 'invalid_workspace'
    );
    return jsonb_build_object('ok', false, 'code', 'invalid_workspace');
  end if;

  if target_subject_id is null
    or not private.view_as_subject_holds_workspace(target_subject_id, safe_workspace)
    or exists (
      select 1 from public.profile_roles privileged_role
      where privileged_role.profile_id = target_subject_id
        and privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
    ) then
    perform private.record_view_as_audit_event(
      'start_denied', actor_id, target_subject_id, null, safe_workspace, 'subject_ineligible'
    );
    return jsonb_build_object('ok', false, 'code', 'subject_ineligible');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(actor_id::text || ':' || auth_session_id::text)
  );
  current_time_value := clock_timestamp();

  for existing_session in
    select * from private.super_admin_view_sessions session_row
    where session_row.actor_profile_id = actor_id
      and session_row.actor_auth_session_id = auth_session_id
      and session_row.status = 'active'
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
    ) or exists (
      select 1 from public.profile_roles privileged_role
      where privileged_role.profile_id = existing_session.subject_profile_id
        and privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
    ) then
      terminal_reason := 'subject_ineligible';
    end if;

    update private.super_admin_view_sessions
    set status = case
          when terminal_reason like '%timeout' then 'expired'
          when terminal_reason is not null then 'invalidated'
          else 'exited'
        end,
        ended_at = current_time_value,
        end_reason = coalesce(terminal_reason, 'user_switch')
    where id = existing_session.id;
    perform private.record_view_as_audit_event(
      case when terminal_reason like '%timeout' then 'session_expired'
        when terminal_reason is not null then 'session_invalidated'
        else 'session_exited' end,
      actor_id, existing_session.subject_profile_id, existing_session.id,
      existing_session.workspace, coalesce(terminal_reason, 'user_switch')
    );
  end loop;

  insert into private.super_admin_view_sessions (
    actor_profile_id, actor_auth_session_id, subject_profile_id, workspace,
    created_at, last_activity_at, expires_at, absolute_expires_at
  ) values (
    actor_id, auth_session_id, target_subject_id, safe_workspace,
    current_time_value, current_time_value,
    current_time_value + interval '20 minutes', current_time_value + interval '60 minutes'
  ) returning id into new_session_id;

  perform private.record_view_as_audit_event(
    'session_started', actor_id, target_subject_id, new_session_id, safe_workspace, 'started'
  );
  return jsonb_build_object('ok', true, 'session_id', new_session_id);
end;
$$;

create or replace function private.validate_view_as_session(target_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  session_row private.super_admin_view_sessions%rowtype;
  current_time_value timestamptz;
  terminal_reason text;
begin
  select * into session_row
  from private.super_admin_view_sessions
  where id = target_session_id
    and actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
  for update;

  if not found then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'session_not_found_for_auth_session'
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
  elsif not private.view_as_subject_holds_workspace(session_row.subject_profile_id, session_row.workspace)
    or exists (
      select 1 from public.profile_roles privileged_role
      where privileged_role.profile_id = session_row.subject_profile_id
        and privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
    ) then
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
      actor_id, session_row.subject_profile_id, target_session_id,
      session_row.workspace, terminal_reason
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

create or replace function private.get_current_view_as_context()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  session_id uuid;
  session_row private.super_admin_view_sessions%rowtype;
begin
  if actor_id is null or auth_session_id is null or not private.view_as_actor_is_eligible(actor_id) then
    return null;
  end if;

  select id into session_id
  from private.super_admin_view_sessions
  where actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
    and status = 'active'
  order by created_at desc
  limit 1;

  if session_id is null or not private.validate_view_as_session(session_id) then
    return null;
  end if;

  select * into session_row
  from private.super_admin_view_sessions
  where id = session_id
    and actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
    and status = 'active';
  if not found then return null; end if;

  return pg_catalog.jsonb_build_object(
    'sessionId', session_row.id,
    'actorProfileId', session_row.actor_profile_id,
    'subjectProfileId', session_row.subject_profile_id,
    'workspace', session_row.workspace,
    'readOnly', true,
    'expiresAt', session_row.expires_at
  );
end;
$$;

create or replace function private.exit_view_as_session(target_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  session_row private.super_admin_view_sessions%rowtype;
  current_time_value timestamptz;
  terminal_reason text;
begin
  if actor_id is null or auth_session_id is null or not private.view_as_actor_is_eligible(actor_id) then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'not_super_admin_or_auth_session'
    );
    return false;
  end if;

  select * into session_row
  from private.super_admin_view_sessions
  where id = target_session_id
    and actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
  for update;

  if not found then
    perform private.record_view_as_audit_event(
      'access_denied', actor_id, null, target_session_id, null, 'session_not_found_for_auth_session'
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

    update private.super_admin_view_sessions
    set status = case when terminal_reason is null then 'exited' else 'expired' end,
        ended_at = current_time_value,
        end_reason = coalesce(terminal_reason, 'user_exit')
    where id = target_session_id;
    perform private.record_view_as_audit_event(
      case when terminal_reason is null then 'session_exited' else 'session_expired' end,
      actor_id, session_row.subject_profile_id, target_session_id,
      session_row.workspace, coalesce(terminal_reason, 'user_exit')
    );
  end if;
  return true;
end;
$$;

create or replace function public.request_view_as_session(target_subject_id uuid, target_workspace text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.start_view_as_session(target_subject_id, target_workspace);
end;
$$;

create function public.end_current_view_as_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  session_id uuid;
begin
  if actor_id is null or auth_session_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_available');
  end if;

  if not private.view_as_actor_is_eligible(actor_id) then
    return jsonb_build_object('ok', true, 'ended', false);
  end if;

  select id into session_id
  from private.super_admin_view_sessions
  where actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
    and status = 'active'
  order by created_at desc
  limit 1;

  if session_id is null then
    return jsonb_build_object('ok', true, 'ended', false);
  end if;

  return jsonb_build_object('ok', private.exit_view_as_session(session_id), 'ended', true);
end;
$$;

revoke all on function private.start_view_as_session(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.validate_view_as_session(uuid) from public, anon, authenticated, service_role;
revoke all on function private.get_current_view_as_context() from public, anon, authenticated, service_role;
revoke all on function private.exit_view_as_session(uuid) from public, anon, authenticated, service_role;
revoke all on function public.request_view_as_session(uuid, text) from public, anon, service_role;
revoke all on function public.end_current_view_as_session() from public, anon, service_role;
grant execute on function public.request_view_as_session(uuid, text) to authenticated;
grant execute on function public.end_current_view_as_session() to authenticated;

comment on function public.request_view_as_session(uuid, text) is
  'Starts or switches the authenticated Super Admin Auth-session-bound View As context after database-side actor and subject validation.';
comment on function public.end_current_view_as_session() is
  'Ends only the active View As context bound to the authenticated Super Admin Auth session.';

-- Keep the established write preflight bound to the same Auth session. Without
-- this replacement, one browser's active session could be selected while a
-- different browser's authenticated request was being checked.
create or replace function public.assert_view_as_writes_allowed()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  auth_session_id uuid := nullif((select auth.jwt() ->> 'session_id'), '')::uuid;
  session_id uuid;
begin
  if actor_id is null or auth_session_id is null or not private.view_as_actor_is_eligible(actor_id) then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(actor_id::text || ':' || auth_session_id::text)
  );

  select id into session_id
  from private.super_admin_view_sessions
  where actor_profile_id = actor_id
    and actor_auth_session_id = auth_session_id
    and status = 'active'
  order by created_at desc
  limit 1;

  if session_id is not null and private.validate_view_as_session(session_id) then
    raise exception using
      errcode = '42501',
      message = 'Application changes are disabled while viewing as another user.';
  end if;
end;
$$;

revoke all on function public.assert_view_as_writes_allowed() from public, anon, service_role;
grant execute on function public.assert_view_as_writes_allowed() to authenticated;
comment on function public.assert_view_as_writes_allowed() is
  'Rejects application mutations only in the current authenticated Super Admin Auth session when its validated View As session is active.';
