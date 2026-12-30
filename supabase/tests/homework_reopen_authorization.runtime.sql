-- Prepared rollback-only contract for 20261229232000_homework_reopen_assigned_team_authorization.sql.
-- The contract tests eligibility only; it never reopens submitted Homework.
begin;

create temporary table homework_reopen_auth_fixture on commit drop as
select distinct
  counseling_case.id as case_id,
  assigned_team.group_type,
  team_member.profile_id as staff_profile_id,
  couple_member.profile_id as couple_profile_id
from public.counseling_cases counseling_case
join public.case_assignments counselor_assignment
  on counselor_assignment.counseling_case_id = counseling_case.id
 and counselor_assignment.assignment_type = 'counselor'
 and counselor_assignment.ended_at is null
join public.groups assigned_team
  on assigned_team.id = counselor_assignment.assigned_group_id
 and assigned_team.active
 and assigned_team.group_type in ('campus_lead_team', 'coach_team', 'counselor_team')
join public.group_members team_member
  on team_member.group_id = assigned_team.id and team_member.ended_at is null
join public.profiles staff_profile
  on staff_profile.id = team_member.profile_id and staff_profile.status = 'active'
join public.profile_roles staff_role
  on staff_role.profile_id = team_member.profile_id
 and staff_role.role = case assigned_team.group_type
   when 'campus_lead_team' then 'campus_lead'::public.app_role
   when 'coach_team' then 'coach'::public.app_role
   else 'counselor'::public.app_role
 end
join public.case_sessions case_session
  on case_session.counseling_case_id = counseling_case.id
 and case_session.status = 'active'
join public.homework_assignments homework_assignment
  on homework_assignment.counseling_case_id = counseling_case.id
 and homework_assignment.unassigned_at is null
join public.homework_assignment_revisions revision
  on revision.homework_assignment_id = homework_assignment.id
 and revision.id = case_session.homework_assignment_revision_id
 and revision.ended_at is null
join public.homework_participant_progress progress
  on progress.assignment_revision_id = revision.id
 and progress.status in ('submitted', 'reviewed')
 and progress.submitted_at is not null
join public.group_members couple_member
  on couple_member.group_id = counseling_case.couple_group_id
 and couple_member.ended_at is null
where counseling_case.status = 'active' and counseling_case.closed_at is null;

create temporary table homework_reopen_supervision_candidate on commit drop as
select distinct eligible.case_id, oversight_member.profile_id
from homework_reopen_auth_fixture eligible
join public.case_assignments oversight_assignment
  on oversight_assignment.counseling_case_id = eligible.case_id
 and oversight_assignment.assignment_type in ('campus_lead', 'coach')
 and oversight_assignment.ended_at is null
join public.groups oversight_team
  on oversight_team.id = oversight_assignment.assigned_group_id and oversight_team.active
join public.group_members oversight_member
  on oversight_member.group_id = oversight_team.id and oversight_member.ended_at is null
join public.profiles oversight_profile
  on oversight_profile.id = oversight_member.profile_id and oversight_profile.status = 'active'
join public.profile_roles oversight_role
  on oversight_role.profile_id = oversight_member.profile_id
 and oversight_role.role = case oversight_team.group_type
   when 'campus_lead_team' then 'campus_lead'::public.app_role
   else 'coach'::public.app_role
 end
where oversight_team.group_type in ('campus_lead_team', 'coach_team')
  and not exists (
    select 1
    from public.case_assignments direct_assignment
    join public.group_members direct_member
      on direct_member.group_id = direct_assignment.assigned_group_id
     and direct_member.profile_id = oversight_member.profile_id
     and direct_member.ended_at is null
    where direct_assignment.counseling_case_id = eligible.case_id
      and direct_assignment.assignment_type = 'counselor'
      and direct_assignment.ended_at is null
  );

create temporary table homework_reopen_oversight_fixture on commit drop as
select candidate.*
from homework_reopen_supervision_candidate candidate
where not exists (
  select 1 from public.profile_roles role_row
  where role_row.profile_id = candidate.profile_id
    and role_row.role in ('admin', 'super_admin')
);

create temporary table homework_reopen_admin_staff_fixture on commit drop as
select candidate.*
from homework_reopen_supervision_candidate candidate
where exists (
  select 1 from public.profile_roles role_row
  where role_row.profile_id = candidate.profile_id
    and role_row.role in ('admin', 'super_admin')
);

create temporary table homework_reopen_admin_fixture on commit drop as
select distinct profile.id as profile_id, role_row.role::text as role_name
from public.profiles profile
join public.profile_roles role_row on role_row.profile_id = profile.id
where profile.status = 'active' and role_row.role in ('admin', 'super_admin');

create temporary table homework_reopen_denial_fixture on commit drop as
select (select case_id from homework_reopen_auth_fixture limit 1) as case_id,
  profile.id as profile_id, 'unrelated active Author'::text as fixture_kind
from public.profiles profile
join public.profile_roles role_row on role_row.profile_id = profile.id and role_row.role = 'author'
where profile.status = 'active'
  and not exists (select 1 from public.profile_roles elevated where elevated.profile_id = profile.id and elevated.role in ('admin', 'super_admin'))
order by profile.id limit 1;

insert into homework_reopen_denial_fixture (case_id, profile_id, fixture_kind)
select (select case_id from homework_reopen_auth_fixture limit 1), profile.id, 'non-active profile'
from public.profiles profile
where profile.status <> 'active'
order by profile.id limit 1;

grant select on homework_reopen_auth_fixture, homework_reopen_oversight_fixture, homework_reopen_admin_staff_fixture, homework_reopen_admin_fixture, homework_reopen_denial_fixture to authenticated;

do $fixture_guard$
begin
  if (select count(distinct group_type) from homework_reopen_auth_fixture) <> 3 then
    raise exception 'Submitted Homework fixtures for all three direct Counselor-of-record team types are required';
  end if;
  if not exists (select 1 from homework_reopen_oversight_fixture) then
    raise exception 'A genuine active supervisory-only staff fixture on an eligible Case is required';
  end if;
  if not exists (select 1 from homework_reopen_admin_staff_fixture) then
    raise exception 'An Admin/Super Admin with an additional staff role fixture is required';
  end if;
  if (select count(distinct role_name) from homework_reopen_admin_fixture) <> 2 then
    raise exception 'Active Admin and Super Admin fixtures are required';
  end if;
  if (select count(distinct fixture_kind) from homework_reopen_denial_fixture) <> 2 then
    raise exception 'Unrelated active Author and non-active profile fixtures are required';
  end if;
end
$fixture_guard$;

set local role authenticated;

do $runtime_contract$
declare
  fixture record;
  admin_fixture record;
  view_subject record;
  view_session jsonb;
begin
  for fixture in select distinct case_id, group_type, staff_profile_id from homework_reopen_auth_fixture loop
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.staff_profile_id::text, 'session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')::text, true);
    perform set_config('request.jwt.claim.sub', fixture.staff_profile_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
    if public.get_homework_reopen_eligibility(fixture.case_id) is not true then
      raise exception 'Direct assigned % team member was denied eligible Homework', fixture.group_type;
    end if;
  end loop;

  for fixture in select case_id, profile_id from homework_reopen_oversight_fixture loop
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.profile_id::text, 'session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')::text, true);
    perform set_config('request.jwt.claim.sub', fixture.profile_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
    if public.get_homework_reopen_eligibility(fixture.case_id) is not false then
      raise exception 'Oversight-only staff member was allowed to reopen Homework';
    end if;
  end loop;

  -- An Admin/Super Admin who also supervises this Case remains allowed by the
  -- explicit organization-wide rule; they are not an oversight-only subject.
  for fixture in select case_id, profile_id from homework_reopen_admin_staff_fixture loop
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.profile_id::text, 'session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')::text, true);
    perform set_config('request.jwt.claim.sub', fixture.profile_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
    if public.get_homework_reopen_eligibility(fixture.case_id) is not true then
      raise exception 'Admin/Super Admin with an additional staff role was denied';
    end if;
  end loop;

  for admin_fixture in select profile_id, role_name from homework_reopen_admin_fixture
  loop
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', admin_fixture.profile_id::text, 'session_id', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')::text, true);
    perform set_config('request.jwt.claim.sub', admin_fixture.profile_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', true);
    if public.get_homework_reopen_eligibility((select case_id from homework_reopen_auth_fixture limit 1)) is not true then
      raise exception '% organization-wide eligibility was denied', admin_fixture.role_name;
    end if;
  end loop;

  for fixture in select case_id, profile_id, fixture_kind from homework_reopen_denial_fixture loop
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.profile_id::text, 'session_id', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')::text, true);
    perform set_config('request.jwt.claim.sub', fixture.profile_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claim.session_id', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', true);
    if public.get_homework_reopen_eligibility(fixture.case_id) is not false then
      raise exception '% was allowed to reopen Homework', fixture.fixture_kind;
    end if;
  end loop;

  select auth_row.case_id, auth_row.couple_profile_id into view_subject
  from homework_reopen_auth_fixture auth_row limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', view_subject.couple_profile_id::text, 'session_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff')::text, true);
  perform set_config('request.jwt.claim.sub', view_subject.couple_profile_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff', true);
  if public.get_homework_reopen_eligibility(view_subject.case_id) is not false then
    raise exception 'Couple member was allowed to reopen Homework';
  end if;

  select auth_row.case_id, auth_row.staff_profile_id,
    case auth_row.group_type when 'campus_lead_team' then 'campus_lead' when 'coach_team' then 'coach' else 'counselor' end as workspace
  into view_subject from homework_reopen_auth_fixture auth_row limit 1;
  select profile_id into admin_fixture from homework_reopen_admin_fixture
  where role_name = 'super_admin' and profile_id <> view_subject.staff_profile_id limit 1;
  if admin_fixture.profile_id is null then raise exception 'A distinct active Super Admin actor is required for View As denial'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', admin_fixture.profile_id::text, 'session_id', '11111111-1111-4111-8111-111111111111')::text, true);
  perform set_config('request.jwt.claim.sub', admin_fixture.profile_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', '11111111-1111-4111-8111-111111111111', true);
  view_session := public.request_view_as_session(view_subject.staff_profile_id, view_subject.workspace);
  if view_session->>'ok' <> 'true' then raise exception 'View As fixture could not start'; end if;
  if public.get_homework_reopen_eligibility(view_subject.case_id) is not false then
    raise exception 'Homework reopening was allowed in View As';
  end if;
  perform public.end_current_view_as_session();

end
$runtime_contract$;

reset role;
set local role anon;
do $anonymous_denial$
begin
  begin
    perform public.get_homework_reopen_eligibility('00000000-0000-4000-8000-000000000000'::uuid);
  exception when insufficient_privilege then
    return;
  end;
  raise exception 'Anonymous eligibility call was not denied';
end
$anonymous_denial$;

rollback;
