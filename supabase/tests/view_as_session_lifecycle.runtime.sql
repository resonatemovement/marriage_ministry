-- Rollback-only contract for 20261229190000_bind_view_as_sessions_to_auth_sessions.sql.
-- It uses current DEV identities only for transactional session rows and audit
-- events; the final ROLLBACK must remove every write made by this contract.
begin;

create temporary table view_as_session_fixture on commit drop as
select distinct on (role_row.role::text)
  actor.id as actor_id,
  subject.id as subject_id,
  role_row.role::text as workspace
from public.profiles actor
join public.profile_roles actor_role
  on actor_role.profile_id = actor.id and actor_role.role = 'super_admin'
join public.profiles subject on subject.status = 'active'
join public.profile_roles role_row
  on role_row.profile_id = subject.id
 and role_row.role in ('campus_lead', 'coach', 'counselor', 'couple')
where actor.status = 'active'
  and subject.id <> actor.id
  and not exists (
    select 1 from public.profile_roles protected_role
    where protected_role.profile_id = subject.id
      and protected_role.role in ('admin', 'super_admin')
  )
order by role_row.role::text, actor.id, subject.id;

do $fixture_guard$
begin
  if (select count(distinct workspace) from view_as_session_fixture) <> 4 then
    raise exception 'Active Super Admin and eligible subject fixtures for every View As workspace are required';
  end if;
  if not exists (
    select 1 from private.super_admin_view_sessions
    where status = 'active' and actor_auth_session_id is null
  ) then
    return;
  end if;
  raise exception 'Unbound active View As sessions remain after migration';
end
$fixture_guard$;

do $runtime_contract$
declare
  fixture record;
  coach_fixture record;
  counselor_fixture record;
  context jsonb;
  result jsonb;
  started_session_id uuid;
  switched_session_id uuid;
  guard_denied boolean;
  inactive_subject_id uuid;
  inactive_subject_status public.profile_status;
  session_status text;
  session_end_reason text;
  actor_session_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  actor_session_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  no_session uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  created_count integer;
begin
  -- Start and end each supported role using the authenticated-only RPC.
  for fixture in select * from view_as_session_fixture order by workspace loop
    perform set_config('request.jwt.claims', jsonb_build_object(
      'role', 'authenticated', 'sub', fixture.actor_id::text,
      'session_id', actor_session_a::text
    )::text, true);
    perform set_config('request.jwt.claim.sub', fixture.actor_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', actor_session_a::text, true);

    result := public.request_view_as_session(fixture.subject_id, fixture.workspace);
    if result->>'ok' <> 'true' or nullif(result->>'session_id', '') is null then
      raise exception 'Database View As start failed for role %', fixture.workspace;
    end if;
    context := public.get_current_view_as_context();
    if context->>'actorProfileId' <> fixture.actor_id::text
      or context->>'subjectProfileId' <> fixture.subject_id::text
      or context->>'workspace' <> fixture.workspace
      or context->>'readOnly' <> 'true' then
      raise exception 'Started database context does not match the validated actor, subject, workspace, and read-only state';
    end if;
    result := public.end_current_view_as_session();
    if result->>'ok' <> 'true' or result->>'ended' <> 'true'
      or public.get_current_view_as_context() is not null then
      raise exception 'Database View As end failed for role %', fixture.workspace;
    end if;
  end loop;

  select * into coach_fixture from view_as_session_fixture where workspace = 'coach';
  select * into counselor_fixture from view_as_session_fixture where workspace = 'counselor';

  -- Two independent Auth sessions for the same Super Admin retain isolated
  -- contexts, even when they view different subjects and roles concurrently.
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', actor_session_a::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_a::text, true);
  result := public.request_view_as_session(coach_fixture.subject_id, 'coach');
  started_session_id := (result->>'session_id')::uuid;

  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', counselor_fixture.actor_id::text,
    'session_id', actor_session_b::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', counselor_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_b::text, true);
  result := public.request_view_as_session(counselor_fixture.subject_id, 'counselor');
  switched_session_id := (result->>'session_id')::uuid;

  context := public.get_current_view_as_context();
  if context->>'subjectProfileId' <> counselor_fixture.subject_id::text
    or context->>'workspace' <> 'counselor' then
    raise exception 'Second Auth session did not resolve its own View As context';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', actor_session_a::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_a::text, true);
  context := public.get_current_view_as_context();
  if context->>'sessionId' <> started_session_id::text
    or context->>'subjectProfileId' <> coach_fixture.subject_id::text
    or context->>'workspace' <> 'coach' then
    raise exception 'First Auth session context was replaced by the concurrent second session';
  end if;
  guard_denied := false;
  begin
    perform public.assert_view_as_writes_allowed();
  exception when sqlstate '42501' then
    guard_denied := true;
  end;
  if not guard_denied then raise exception 'View As mutation guard did not reject the active session'; end if;

  -- Switching identity inside one Auth session exits only its previous row.
  result := public.request_view_as_session(counselor_fixture.subject_id, 'counselor');
  if result->>'ok' <> 'true' then raise exception 'View As user switch failed'; end if;
  context := public.get_current_view_as_context();
  if context->>'subjectProfileId' <> counselor_fixture.subject_id::text
    or context->>'workspace' <> 'counselor' then
    raise exception 'Switched Auth session did not resolve its replacement context';
  end if;
  if (select status from private.super_admin_view_sessions where id = started_session_id) <> 'exited'
    or (select end_reason from private.super_admin_view_sessions where id = started_session_id) <> 'user_switch' then
    raise exception 'Previous View As session was not preserved as an audited exit';
  end if;
  if not exists (
    select 1 from private.super_admin_view_audit_events
    where session_id = started_session_id and event_type = 'session_exited' and result_code = 'user_switch'
  ) then
    raise exception 'User switch audit event is missing';
  end if;
  if (select count(*) from private.super_admin_view_sessions
      where actor_profile_id = coach_fixture.actor_id
        and actor_auth_session_id = actor_session_a and status = 'active') <> 1 then
    raise exception 'Auth-session unique active-session invariant failed after switch';
  end if;

  -- Ending session A does not end session B, and vice versa.
  result := public.end_current_view_as_session();
  if result->>'ok' <> 'true' then raise exception 'Current Auth session exit failed'; end if;
  if (select status from private.super_admin_view_sessions where id = switched_session_id) <> 'active' then
    raise exception 'Ending one Auth session altered the other concurrent session';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', no_session::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', no_session::text, true);
  guard_denied := false;
  begin
    perform public.assert_view_as_writes_allowed();
  exception when sqlstate '42501' then
    guard_denied := true;
  end;
  if guard_denied then raise exception 'Another browser Auth session was incorrectly mutation-blocked'; end if;
  result := public.end_current_view_as_session();
  if result->>'ended' <> 'false'
    or (select status from private.super_admin_view_sessions where id = switched_session_id) <> 'active' then
    raise exception 'Mismatched Auth session ended another session';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', counselor_fixture.actor_id::text,
    'session_id', actor_session_b::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', counselor_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_b::text, true);
  result := public.end_current_view_as_session();
  if result->>'ok' <> 'true' or result->>'ended' <> 'true' then
    raise exception 'Second Auth session exit failed';
  end if;

  -- Expired context is rejected and marked terminal on access.
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', actor_session_a::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_a::text, true);
  result := public.request_view_as_session(coach_fixture.subject_id, 'coach');
  started_session_id := (result->>'session_id')::uuid;
  update private.super_admin_view_sessions
  set expires_at = clock_timestamp() - interval '1 second',
      last_activity_at = clock_timestamp() - interval '30 seconds'
  where id = started_session_id;
  context := public.get_current_view_as_context();
  select status into session_status from private.super_admin_view_sessions where id = started_session_id;
  if context is not null or session_status <> 'expired' then
    raise exception 'Expired database View As context was not rejected and closed';
  end if;

  -- The selected subject becoming inactive invalidates an already active row.
  result := public.request_view_as_session(coach_fixture.subject_id, 'coach');
  started_session_id := (result->>'session_id')::uuid;
  select status into inactive_subject_status from public.profiles where id = coach_fixture.subject_id;
  inactive_subject_id := coach_fixture.subject_id;
  update public.profiles set status = 'deactivated', deactivated_at = clock_timestamp()
  where id = inactive_subject_id;
  context := public.get_current_view_as_context();
  select status, end_reason into session_status, session_end_reason
  from private.super_admin_view_sessions where id = started_session_id;
  if context is not null or session_status <> 'invalidated' or session_end_reason <> 'subject_ineligible' then
    raise exception 'Inactive View As subject was not denied and invalidated';
  end if;
  update public.profiles set status = inactive_subject_status, deactivated_at = null
  where id = inactive_subject_id;

  -- A different Auth session cannot read or end the active session.
  result := public.request_view_as_session(coach_fixture.subject_id, 'coach');
  started_session_id := (result->>'session_id')::uuid;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', no_session::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', no_session::text, true);
  if public.get_current_view_as_context() is not null then
    raise exception 'Mismatched Auth session accessed another session context';
  end if;
  result := public.end_current_view_as_session();
  if result->>'ok' <> 'true' or result->>'ended' <> 'false'
    or (select status from private.super_admin_view_sessions where id = started_session_id) <> 'active' then
    raise exception 'Mismatched Auth session ended another session';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text,
    'session_id', actor_session_a::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', actor_session_a::text, true);
  result := public.end_current_view_as_session();
  if result->>'ok' <> 'true' or result->>'ended' <> 'true'
    or (select status from private.super_admin_view_sessions where id = started_session_id) <> 'exited' then
    raise exception 'Current Auth session could not clean up after mismatch check';
  end if;

  -- Unauthorized actor and missing Auth session fail before a session row is created.
  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.subject_id::text,
    'session_id', no_session::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.subject_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', no_session::text, true);
  result := public.request_view_as_session(counselor_fixture.subject_id, 'counselor');
  if result->>'ok' <> 'false' then raise exception 'Unauthorized non-Super-Admin start succeeded'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object(
    'role', 'authenticated', 'sub', coach_fixture.actor_id::text
  )::text, true);
  perform set_config('request.jwt.claim.sub', coach_fixture.actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', '', true);
  result := public.request_view_as_session(coach_fixture.subject_id, 'coach');
  if result->>'ok' <> 'false' then raise exception 'Start without an Auth session ID succeeded'; end if;

  select count(*) into created_count from private.super_admin_view_sessions
  where actor_profile_id in (select distinct actor_id from view_as_session_fixture)
    and created_at >= transaction_timestamp();
  if created_count < 8 then raise exception 'Lifecycle coverage did not exercise enough transactional session rows'; end if;
end
$runtime_contract$;

do $acl_contract$
declare request_acl aclitem[]; end_acl aclitem[];
begin
  if not has_function_privilege('authenticated', 'public.request_view_as_session(uuid,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.request_view_as_session(uuid,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'private.start_view_as_session(uuid,text)', 'EXECUTE') then
    raise exception 'View As start grants are invalid';
  end if;
  if not has_function_privilege('authenticated', 'public.end_current_view_as_session()', 'EXECUTE')
    or has_function_privilege('anon', 'public.end_current_view_as_session()', 'EXECUTE')
    or has_function_privilege('authenticated', 'private.exit_view_as_session(uuid)', 'EXECUTE') then
    raise exception 'View As end grants are invalid';
  end if;
  select proacl into request_acl from pg_proc where oid='public.request_view_as_session(uuid,text)'::regprocedure;
  select proacl into end_acl from pg_proc where oid='public.end_current_view_as_session()'::regprocedure;
  if exists(select 1 from pg_catalog.aclexplode(request_acl) acl where acl.grantee=0 and acl.privilege_type='EXECUTE')
    or exists(select 1 from pg_catalog.aclexplode(end_acl) acl where acl.grantee=0 and acl.privilege_type='EXECUTE') then
    raise exception 'View As lifecycle RPC is executable by PUBLIC';
  end if;
  if (select prosecdef from pg_proc where oid='public.request_view_as_session(uuid,text)'::regprocedure) is distinct from true
    or (select prosecdef from pg_proc where oid='public.end_current_view_as_session()'::regprocedure) is distinct from true then
    raise exception 'View As lifecycle RPC must remain SECURITY DEFINER';
  end if;
end
$acl_contract$;

rollback;
