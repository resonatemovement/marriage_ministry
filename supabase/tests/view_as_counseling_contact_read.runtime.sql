-- Prepared rollback-only contract for 20261229184436_view_as_counseling_contact_read.sql.
-- Use existing active DEV identities/assignments; no fixture rows are inserted.
begin;

create temporary table view_as_contact_fixture on commit drop as
select distinct on (role_row.role)
  actor.id actor_id, subject.id subject_id, role_row.role::text workspace,
  counseling_case.id case_id, counseling_case.couple_group_id, team.id team_id
from public.profiles actor
join public.profile_roles actor_role on actor_role.profile_id=actor.id and actor_role.role='super_admin'
join public.profiles subject on subject.status='active'
join public.profile_roles role_row on role_row.profile_id=subject.id and role_row.role in ('campus_lead','coach','counselor')
join public.group_members membership on membership.profile_id=subject.id and membership.ended_at is null
join public.groups team on team.id=membership.group_id and team.active
join public.case_assignments assignment on assignment.assigned_group_id=team.id and assignment.assignment_type='counselor' and assignment.ended_at is null
join public.counseling_cases counseling_case on counseling_case.id=assignment.counseling_case_id
where actor.status='active'
  and not exists(select 1 from public.profile_roles privileged where privileged.profile_id=subject.id and privileged.role in ('admin','super_admin'))
  and team.group_type::text=case role_row.role::text when 'campus_lead' then 'campus_lead_team' when 'coach' then 'coach_team' else 'counselor_team' end
  and not exists(select 1 from private.super_admin_view_sessions session where session.actor_profile_id=actor.id and session.status='active')
order by role_row.role, actor.id, subject.id, counseling_case.id;

do $fixture_guard$
begin
  if not exists(select 1 from view_as_contact_fixture where workspace='campus_lead')
    or not exists(select 1 from view_as_contact_fixture where workspace='coach')
    or not exists(select 1 from view_as_contact_fixture where workspace='counselor') then
    raise exception 'Active direct-care fixtures for Campus Lead, Coach, Counselor and Super Admin are required';
  end if;
end
$fixture_guard$;

do $runtime_contract$
declare fixture record; normal_rows jsonb; view_rows jsonb; other_case uuid; unrelated_case uuid; inactive_fixture record;
  auth_session_id uuid;
begin
  for fixture in select * from view_as_contact_fixture loop
    auth_session_id := gen_random_uuid();
    perform set_config('request.jwt.claims',jsonb_build_object(
      'role','authenticated','sub',fixture.subject_id::text,'session_id',auth_session_id::text
    )::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claim.sub',fixture.subject_id::text,true);
    perform set_config('request.jwt.claim.session_id',auth_session_id::text,true);
    select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.member_position nulls last,row_data.member_id),'[]'::jsonb)
      into normal_rows from public.get_counseling_contact_group(fixture.case_id,fixture.couple_group_id) row_data;
    if normal_rows='[]'::jsonb then raise exception 'Direct login compatibility failed for %',fixture.workspace; end if;

    perform set_config('request.jwt.claims',jsonb_build_object(
      'role','authenticated','sub',fixture.actor_id::text,'session_id',auth_session_id::text
    )::text,true);
    perform set_config('request.jwt.claim.sub',fixture.actor_id::text,true);
    perform set_config('request.jwt.claim.session_id',auth_session_id::text,true);
    insert into private.super_admin_view_sessions(actor_profile_id,actor_auth_session_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at)
    values(fixture.actor_id,auth_session_id,fixture.subject_id,fixture.workspace,'active',now(),now(),now()+interval '20 minutes',now()+interval '60 minutes');
    if public.get_current_view_as_context()->>'subjectProfileId' <> fixture.subject_id::text then raise exception 'Validated private View As subject mismatch'; end if;
    select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.member_position nulls last,row_data.member_id),'[]'::jsonb)
      into view_rows from public.get_view_as_counseling_contact_group(fixture.case_id,fixture.couple_group_id) row_data;
    if view_rows is distinct from normal_rows then raise exception 'View As projection differs for %',fixture.workspace; end if;

    if exists(select 1 from public.get_view_as_counseling_contact_group(fixture.case_id,fixture.team_id)) then
      raise exception 'Non-Couple target group was returned';
    end if;
    select id into other_case from public.counseling_cases
    where id<>fixture.case_id and campus_id is distinct from (
      select campus_id from public.counseling_cases where id=fixture.case_id
    ) limit 1;
    if other_case is null then raise exception 'Cross-campus Case fixture is unavailable'; end if;
    if exists(select 1 from public.get_view_as_counseling_contact_group(other_case,fixture.couple_group_id)) then
      raise exception 'Cross-campus Couple was returned';
    end if;
    select id into unrelated_case from public.counseling_cases where id<>fixture.case_id limit 1;
    if unrelated_case is null then raise exception 'Unrelated Case fixture is unavailable'; end if;
    if exists(select 1 from public.get_view_as_counseling_contact_group(unrelated_case,fixture.couple_group_id)) then
      raise exception 'Unrelated Case/Couple was returned';
    end if;
    update private.super_admin_view_sessions set status='exited',ended_at=now(),end_reason='user_exit'
    where actor_profile_id=fixture.actor_id and status='active';
  end loop;

  -- Temporarily deactivate an existing target inside this transaction. The
  -- profile and invalidated session are restored by the final ROLLBACK.
  select * into inactive_fixture from view_as_contact_fixture where workspace='coach' limit 1;
  auth_session_id := gen_random_uuid();
  perform set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',inactive_fixture.actor_id::text,'session_id',auth_session_id::text
  )::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claim.sub',inactive_fixture.actor_id::text,true);
  perform set_config('request.jwt.claim.session_id',auth_session_id::text,true);
  insert into private.super_admin_view_sessions(actor_profile_id,actor_auth_session_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at)
  values(inactive_fixture.actor_id,auth_session_id,inactive_fixture.subject_id,inactive_fixture.workspace,'active',now(),now(),now()+interval '20 minutes',now()+interval '60 minutes');
  update public.profiles set status='deactivated',deactivated_at=now() where id=inactive_fixture.subject_id;
  if exists(select 1 from public.get_view_as_counseling_contact_group(inactive_fixture.case_id,inactive_fixture.couple_group_id)) then
    raise exception 'Inactive impersonated subject received a contact projection';
  end if;
  update public.profiles set status='active',deactivated_at=null where id=inactive_fixture.subject_id;
  update private.super_admin_view_sessions set status='exited',ended_at=now(),end_reason='user_exit'
  where actor_profile_id=inactive_fixture.actor_id and status='active';

  -- The function accepts no target identity/role parameters. A non-Super-Admin
  -- actor without a validated private View As session must receive no rows.
  perform set_config('request.jwt.claim.sub',(select subject_id::text from view_as_contact_fixture limit 1),true);
  if exists(select 1 from public.get_view_as_counseling_contact_group(
    (select case_id from view_as_contact_fixture limit 1),(select couple_group_id from view_as_contact_fixture limit 1))) then
    raise exception 'Non-Super-Admin actor received a View As projection';
  end if;
  perform set_config('request.jwt.claim.role','anon',true);
  perform set_config('request.jwt.claim.sub','',true);
  if exists(select 1 from public.get_view_as_counseling_contact_group(
    (select case_id from view_as_contact_fixture limit 1),(select couple_group_id from view_as_contact_fixture limit 1))) then
    raise exception 'Anonymous caller received a View As projection';
  end if;
end
$runtime_contract$;

do $acl_contract$
declare function_acl aclitem[];
begin
  if not has_function_privilege('authenticated','public.get_view_as_counseling_contact_group(uuid,uuid)','EXECUTE')
    or has_function_privilege('anon','public.get_view_as_counseling_contact_group(uuid,uuid)','EXECUTE') then
    raise exception 'View As RPC execution grants are too broad';
  end if;
  select proacl into function_acl from pg_proc where oid='public.get_view_as_counseling_contact_group(uuid,uuid)'::regprocedure;
  if exists(select 1 from pg_catalog.aclexplode(function_acl) acl where acl.grantee=0 and acl.privilege_type='EXECUTE') then
    raise exception 'View As RPC is executable by PUBLIC';
  end if;
  if (select prosecdef from pg_proc where oid='public.get_view_as_counseling_contact_group(uuid,uuid)'::regprocedure) is distinct from true then
    raise exception 'View As RPC security configuration changed';
  end if;
  if (select provolatile from pg_proc where oid='public.get_view_as_counseling_contact_group(uuid,uuid)'::regprocedure) is distinct from 'v' then
    raise exception 'View As RPC must permit the validated session lifecycle check';
  end if;
end
$acl_contract$;

rollback;
