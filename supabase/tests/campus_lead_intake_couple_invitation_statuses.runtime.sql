-- DEV only. Replace the marker with the reviewed migration SQL for rehearsal.
-- This contract creates temporary transactional fixtures and ends in ROLLBACK.
begin;
-- APPROVED_MIGRATION_SQL

create temporary table status_actors on commit drop as
with lead as (
  select profile.id, assignment.campus_id
  from public.profiles profile
  join public.profile_roles role on role.profile_id=profile.id and role.role='campus_lead'
  join public.campus_lead_assignments assignment on assignment.profile_id=profile.id and assignment.ended_at is null
  join public.campuses campus on campus.id=assignment.campus_id and campus.active
  join public.groups team on team.campus_id=assignment.campus_id and team.group_type='campus_lead_team'::public.group_type and team.active
  join public.group_members membership on membership.group_id=team.id and membership.profile_id=profile.id and membership.ended_at is null
  where profile.status='active'
  order by profile.id, assignment.started_at
  limit 1
), coach as (
  select profile.id from public.profiles profile
  join public.profile_roles role on role.profile_id=profile.id and role.role='coach'
  where profile.status='active' order by profile.id limit 1
), admin as (
  select profile.id from public.profiles profile
  join public.profile_roles role on role.profile_id=profile.id and role.role='admin'
  where profile.status='active' order by profile.id limit 1
), super_admin as (
  select profile.id from public.profiles profile
  join public.profile_roles role on role.profile_id=profile.id and role.role='super_admin'
  where profile.status='active' order by profile.id limit 1
), other as (
  select campus.id from public.campuses campus, lead
  where campus.active and campus.id<>lead.campus_id
    and not exists(select 1 from public.campus_lead_assignments assignment where assignment.profile_id=lead.id and assignment.campus_id=campus.id and assignment.ended_at is null)
  order by campus.id limit 1
), second_lead as (
  select profile.id
  from public.profiles profile
  join public.profile_roles role on role.profile_id=profile.id and role.role='campus_lead'
  join public.campus_lead_assignments assignment on assignment.profile_id=profile.id and assignment.ended_at is null
  where profile.status='active'
    and assignment.campus_id=(select campus_id from lead)
    and profile.id<>(select id from lead)
  order by profile.id limit 1
)
select lead.id as lead_id, second_lead.id as inactive_lead_id, coach.id as coach_id, admin.id as admin_id, super_admin.id as super_admin_id,
  lead.campus_id as lead_campus, other.id as other_campus
from lead cross join second_lead cross join coach cross join admin cross join super_admin cross join other;

create temporary table status_fixture (
  lead_id uuid not null, inactive_lead_id uuid not null, coach_id uuid not null, admin_id uuid not null, super_admin_id uuid not null,
  lead_campus uuid not null, other_campus uuid not null,
  group_id uuid not null default gen_random_uuid(), unrelated_group_id uuid not null default gen_random_uuid(), request_id uuid not null default gen_random_uuid(),
  lifecycle_status public.invitation_status not null
) on commit drop;
insert into status_fixture(lead_id,inactive_lead_id,coach_id,admin_id,super_admin_id,lead_campus,other_campus,lifecycle_status)
select actor.lead_id,actor.inactive_lead_id,actor.coach_id,actor.admin_id,actor.super_admin_id,actor.lead_campus,actor.other_campus,state::public.invitation_status
from status_actors actor cross join unnest(array['pending','accepted','expired','revoked']) as states(state);
create temporary table cross_fixture(group_id uuid not null default gen_random_uuid(),request_id uuid not null default gen_random_uuid(),campus_id uuid not null) on commit drop;
insert into cross_fixture(campus_id) select distinct other_campus from status_actors;
create temporary table status_assertions(name text primary key) on commit drop;
grant select on status_actors,status_fixture,cross_fixture to authenticated,anon;
grant select,insert on status_assertions to authenticated,anon;

update public.profiles
set status='deactivated'::public.profile_status,deactivated_at=now()
where id=(select inactive_lead_id from status_actors);

do $$ begin
  if not exists(select 1 from status_actors) or (select count(*) from status_fixture)<>4 then
    raise exception 'FAIL: active Campus Lead, Coach, Admin, and two campus fixtures are required';
  end if;
end $$;

insert into public.groups(id,group_type,name,campus_id)
select group_id,'couple'::public.group_type,'Rollback Campus Lead status group',lead_campus from status_fixture
union all
select unrelated_group_id,'couple'::public.group_type,'Rollback unrelated invitation group',lead_campus from status_fixture;
insert into public.groups(id,group_type,name,campus_id)
select group_id,'couple'::public.group_type,'Rollback cross-campus status group',campus_id from cross_fixture;
insert into public.intake_requests(id,status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,referral_source_other,invited_group_id)
select request_id,'invited','married',lead_campus,false,array['lay_counselor'],'Rollback status projection','other','Rollback-only fixture',group_id from status_fixture;
insert into public.intake_requests(id,status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,referral_source_other,invited_group_id)
select request_id,'invited','married',campus_id,false,array['lay_counselor'],'Rollback cross-campus projection','other','Rollback-only fixture',group_id from cross_fixture;
insert into public.intake_request_people(intake_request_id,person_position,first_name,last_name,email,phone,city)
select request_id,'requester'::public.intake_request_person_position,'Runtime','Requester',request_id::text||'-requester@example.invalid','0000000000','Verifier' from status_fixture
union all
select request_id,'partner'::public.intake_request_person_position,'Runtime','Partner',request_id::text||'-partner@example.invalid','0000000000','Verifier' from status_fixture;
insert into public.intake_request_people(intake_request_id,person_position,first_name,last_name,email,phone,city)
select request_id,'requester'::public.intake_request_person_position,'Runtime','Cross Campus',request_id::text||'-requester@example.invalid','0000000000','Verifier' from cross_fixture;
insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status,accepted_at,revoked_at)
select fixture.request_id::text||'-requester@example.invalid','Runtime','Requester','couple'::public.app_role,fixture.lead_campus,fixture.group_id,fixture.admin_id,fixture.lifecycle_status,
  case when fixture.lifecycle_status='accepted' then now() else null end,
  case when fixture.lifecycle_status='revoked' then now() else null end from status_fixture fixture
union all
select fixture.request_id::text||'-partner@example.invalid','Runtime','Partner','couple'::public.app_role,fixture.lead_campus,fixture.group_id,fixture.admin_id,fixture.lifecycle_status,
  case when fixture.lifecycle_status='accepted' then now() else null end,
  case when fixture.lifecycle_status='revoked' then now() else null end from status_fixture fixture
union all
select fixture.request_id::text||'-requester@example.invalid','Unrelated','Group Member','couple'::public.app_role,fixture.lead_campus,fixture.unrelated_group_id,fixture.admin_id,'expired'::public.invitation_status,null,null from status_fixture fixture;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare fixture status_fixture%rowtype; count_rows integer; statuses text[]; error_text text;
begin
  for fixture in select * from status_fixture loop
    perform set_config('request.jwt.claim.sub',fixture.lead_id::text,true);
    select count(*), array_agg(distinct invitation.status order by invitation.status)
      into count_rows,statuses
      from public.get_campus_lead_intake_couple_invitation_statuses(fixture.request_id) invitation;
    if count_rows<>2 or statuses is distinct from array[fixture.lifecycle_status::text] then
      raise exception 'FAIL: expected two request-associated % invitations, got %, %',fixture.lifecycle_status,count_rows,statuses;
    end if;
  end loop;
  insert into status_assertions values('same-campus pending, accepted, expired, and revoked statuses; unrelated group excluded');

  select * into fixture from status_fixture where lifecycle_status='pending' limit 1;
  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  select count(*) into count_rows from public.invitations where group_id=fixture.group_id and intended_role='couple';
  if count_rows<>2 then raise exception 'FAIL: Admin group-scoped invitation read returned % rows',count_rows; end if;
  insert into status_assertions values('Admin retains group-scoped invitation read');

  perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
  select count(*) into count_rows from public.invitations where group_id=fixture.group_id and intended_role='couple';
  if count_rows<>2 then raise exception 'FAIL: Super Admin group-scoped invitation read returned % rows',count_rows; end if;
  insert into status_assertions values('Super Admin retains group-scoped invitation read');

  perform set_config('request.jwt.claim.sub',fixture.lead_id::text,true);
  select count(*) into count_rows from public.invitations where group_id=fixture.group_id;
  if count_rows<>0 then raise exception 'FAIL: Campus Lead gained direct invitation-table access'; end if;
  insert into status_assertions values('Campus Lead receives no direct invitation-table access');

  select count(*) into count_rows from public.get_campus_lead_intake_couple_invitation_statuses(fixture.request_id);
  if count_rows<>2 then raise exception 'FAIL: unrelated same-campus group invitation leaked into Intake projection'; end if;
  insert into status_assertions values('unrelated same-campus group denied from Intake projection');

  select * into fixture from status_fixture limit 1;
  perform set_config('request.jwt.claim.sub',fixture.lead_id::text,true);
  error_text:=null;
  begin perform * from public.get_campus_lead_intake_couple_invitation_statuses((select request_id from cross_fixture limit 1));
  exception when others then error_text:=sqlerrm; end;
  if error_text is null then raise exception 'FAIL: cross-campus request was allowed'; end if;
  insert into status_assertions values('cross-campus denial');

  perform set_config('request.jwt.claim.sub',fixture.coach_id::text,true);
  error_text:=null;
  begin perform * from public.get_campus_lead_intake_couple_invitation_statuses(fixture.request_id);
  exception when others then error_text:=sqlerrm; end;
  if error_text is null then raise exception 'FAIL: Coach read was allowed'; end if;
  insert into status_assertions values('Coach denial');

  perform set_config('request.jwt.claim.sub',fixture.inactive_lead_id::text,true);
  error_text:=null;
  begin perform * from public.get_campus_lead_intake_couple_invitation_statuses(fixture.request_id);
  exception when others then error_text:=sqlerrm; end;
  if error_text is null then raise exception 'FAIL: inactive Campus Lead read was allowed'; end if;
  insert into status_assertions values('inactive Campus Lead denial');

  perform set_config('request.jwt.claim.sub','0317d343-cd99-473e-ad94-02fc79107da5',true);
  select count(*) into count_rows
  from public.get_campus_lead_intake_couple_invitation_statuses('9caace47-6212-4888-8f91-b956ace3043a') invitation
  where invitation.invitation_id in ('3153a110-c398-4779-b11e-cc54285d47b1','9756dcec-8235-40f6-8ad6-60b310aa63df')
    and invitation.status='pending';
  if count_rows<>2 then raise exception 'FAIL: Reed Richards and Sue Storm pending invitations were not returned'; end if;
  insert into status_assertions values('Reed Richards and Sue Storm actual pending invitations visible to their Hayward Campus Lead');
end $$;
reset role;

update public.profiles
set status='active'::public.profile_status,deactivated_at=null
where id=(select inactive_lead_id from status_actors);

set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
do $$ declare fixture status_fixture%rowtype; denied boolean:=false;
begin
  select * into fixture from status_fixture limit 1;
  begin perform * from public.get_campus_lead_intake_couple_invitation_statuses(fixture.request_id);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL: anonymous execution was allowed'; end if;
  insert into status_assertions values('anonymous execution denied');
end $$;
reset role;

do $$ begin
  if exists(select 1 from pg_policies where schemaname='public' and tablename='invitations' and qual ilike '%campus_lead%') then
    raise exception 'FAIL: invitations-table RLS was broadened for Campus Leads';
  end if;
  insert into status_assertions values('invitations-table RLS unchanged');
  if (select count(*) from status_assertions)<>11 then raise exception 'FAIL: expected 11 runtime assertions'; end if;
  raise notice 'PASS: % Campus Lead status assertions; invitation RLS unchanged', (select count(*) from status_assertions);
end $$;
select * from status_assertions order by name;
rollback;
