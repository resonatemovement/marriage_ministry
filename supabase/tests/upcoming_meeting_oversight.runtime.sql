-- Rollback-only authorized contract. Expand the pending migration into this transaction before execution.
begin;

create temporary table oversight_fixture on commit drop as
with admin_actor as (
  select profile.id
  from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id
    and role_row.role in ('admin','super_admin')
  where profile.status='active'
    and not exists (
      select 1 from private.super_admin_view_sessions session_row
      where session_row.actor_profile_id=profile.id and session_row.status='active'
        and session_row.expires_at>now() and session_row.absolute_expires_at>now()
    )
  order by profile.id limit 1
), lead_scope as (
  -- A Campus Lead team has two members with the same campus scope. Select one
  -- profile per campus so the rollback fixture represents one actor and one
  -- scope rather than duplicating the same eligible case for both members.
  select (array_agg(profile.id order by profile.id))[1] as lead_id, assignment.campus_id
  from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='campus_lead'
  join public.campus_lead_assignments assignment on assignment.profile_id=profile.id and assignment.ended_at is null
  join public.campuses campus on campus.id=assignment.campus_id and campus.active
  where profile.status='active'
  group by assignment.campus_id
), eligible_case as (
  select counseling_case.id as case_id, couple.id as couple_group_id,
         target_team.id as team_id, target_team.campus_id,
         active_session.id as case_session_id, active_session.session_id,
         row_number() over(order by counseling_case.id,target_team.id) as fixture_rank
  from public.counseling_cases counseling_case
  join public.groups couple on couple.id=counseling_case.couple_group_id and couple.group_type='couple' and couple.active
  join public.case_assignments assignment on assignment.counseling_case_id=counseling_case.id
    and assignment.assignment_type='counselor' and assignment.ended_at is null
  join public.groups target_team on target_team.id=assignment.assigned_group_id
    and target_team.group_type in ('coach_team','counselor_team') and target_team.active
  join lead_scope on lead_scope.campus_id=target_team.campus_id
  join public.case_sessions active_session on active_session.counseling_case_id=counseling_case.id and active_session.status='active'
  where counseling_case.status in ('matched','active','pending_final') and counseling_case.closed_at is null
    and exists(select 1 from private.couple_affiliated_campuses(couple.id) affiliation where affiliation.campus_id=target_team.campus_id)
    and exists(
      select 1 from public.case_session_meetings historical
      where historical.counseling_case_id=counseling_case.id and historical.starts_at<now()
    )
    and not exists(
      select 1 from public.case_session_meetings meeting
      where meeting.counseling_case_id=counseling_case.id and meeting.starts_at>=now()
        and meeting.completed_at is null and meeting.cancelled_at is null
    )
), couple_actor as (
  select membership.profile_id
  from eligible_case candidate
  join public.group_members membership on membership.group_id=candidate.couple_group_id and membership.ended_at is null
  join public.profile_roles role_row on role_row.profile_id=membership.profile_id and role_row.role='couple'
  join public.profiles profile on profile.id=membership.profile_id and profile.status='active'
  where candidate.fixture_rank=1 order by membership.member_position nulls last limit 1
)
select admin_actor.id as admin_id, lead_scope.lead_id, couple_actor.profile_id as couple_id,
       eligible_case.case_id, eligible_case.team_id, eligible_case.campus_id,
       eligible_case.case_session_id, eligible_case.session_id,
       (select campus.id from public.campuses campus where campus.active
        and campus.id<>eligible_case.campus_id
        and not exists(select 1 from public.campus_lead_assignments assignment
          where assignment.profile_id=lead_scope.lead_id and assignment.campus_id=campus.id and assignment.ended_at is null)
        order by campus.id limit 1) as foreign_campus_id
from admin_actor cross join lead_scope
join eligible_case on eligible_case.fixture_rank=1 and eligible_case.campus_id=lead_scope.campus_id
cross join couple_actor;

grant select on oversight_fixture to authenticated,anon;
create temporary table oversight_assertions(assertion text not null) on commit drop;
grant insert,select on oversight_assertions to authenticated,anon;
create temporary table oversight_baseline(progress jsonb,campus_projection jsonb) on commit drop;
grant select,insert on oversight_baseline to authenticated,anon;

do $fixture_guard$
begin
  if (select count(*) from oversight_fixture)<>1
    or (select foreign_campus_id from oversight_fixture) is null then
    raise exception 'Eligible active Admin, Campus Lead, assigned Case/Session, Couple, and foreign-campus fixtures are required';
  end if;
end
$fixture_guard$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $baseline$
declare fixture oversight_fixture%rowtype; progress_row record; projection_row record;
begin
  select * into fixture from oversight_fixture;
  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  select * into progress_row from public.get_counseling_oversight_progress(fixture.team_id)
    where counseling_case_id=fixture.case_id;
  select * into projection_row from public.get_campus_lead_oversight_projection_v2(fixture.campus_id)
    where counseling_case_id=fixture.case_id;
  if progress_row.counseling_case_id is null or projection_row.counseling_case_id is null then
    raise exception 'Authorized baseline projections did not return the selected Case';
  end if;
  insert into oversight_baseline values(
    to_jsonb(progress_row)-'next_meeting_at',
    to_jsonb(projection_row)-'meeting_status'-'meeting_starts_at'
  );
  insert into oversight_assertions values('Admin/Super Admin baseline access succeeds');
end
$baseline$;
reset role;

create temporary table oversight_test_meetings(
  kind text primary key, meeting_id uuid not null, starts_at timestamptz not null,
  cancelled boolean not null default false, completed boolean not null default false
) on commit drop;
grant select on oversight_test_meetings to authenticated;
insert into oversight_test_meetings(kind,meeting_id,starts_at,cancelled,completed)
select test.kind,gen_random_uuid(),base.starts_at+(test.day_offset*interval '1 day'),test.cancelled,test.completed
from oversight_fixture fixture
cross join lateral (
  select greatest(now()+interval '1 day',
    coalesce(max(existing.starts_at)+interval '1 day',now()+interval '1 day')) as starts_at
  from public.case_session_meetings existing
  where existing.counseling_case_id=fixture.case_id and existing.case_session_id=fixture.case_session_id
) base
cross join lateral (values
  ('cancelled',1,true,false),('completed',2,false,true),
  ('nearest',3,false,false),('later',4,false,false)
) test(kind,day_offset,cancelled,completed)
order by test.day_offset;

insert into public.case_session_meetings(
  id,counseling_case_id,case_session_id,session_id,starts_at,ends_at,location,
  scheduled_by,completed_at,completed_by,cancelled_at,cancelled_by
)
select test.meeting_id,fixture.case_id,fixture.case_session_id,fixture.session_id,
  test.starts_at,test.starts_at+interval '1 hour','Rollback-only oversight verifier',
  fixture.admin_id,
  case when test.completed then test.starts_at+interval '1 hour' else null end,
  case when test.completed then fixture.admin_id else null end,
  case when test.cancelled then now() else null end,
  case when test.cancelled then fixture.admin_id else null end
from oversight_test_meetings test cross join oversight_fixture fixture
order by test.starts_at;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $nearest$
declare fixture oversight_fixture%rowtype; progress_row record; projection_row record; expected timestamptz;
begin
  select * into fixture from oversight_fixture;
  select starts_at into expected from oversight_test_meetings where kind='nearest';
  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  select * into progress_row from public.get_counseling_oversight_progress(fixture.team_id)
    where counseling_case_id=fixture.case_id;
  select * into projection_row from public.get_campus_lead_oversight_projection_v2(fixture.campus_id)
    where counseling_case_id=fixture.case_id;
  if progress_row.next_meeting_at is distinct from expected
    or projection_row.meeting_starts_at is distinct from expected
    or projection_row.meeting_status is distinct from 'scheduled' then
    raise exception 'Projections did not exclude cancelled/completed/past rows and choose nearest eligible';
  end if;
  if to_jsonb(progress_row)-'next_meeting_at' is distinct from (select progress from oversight_baseline)
    or to_jsonb(projection_row)-'meeting_status'-'meeting_starts_at' is distinct from (select campus_projection from oversight_baseline) then
    raise exception 'Unrelated projection fields changed';
  end if;
  insert into oversight_assertions values('Cancelled, completed, and past excluded; nearest eligible selected; other output unchanged');
end
$nearest$;

do $campus_scope$
declare fixture oversight_fixture%rowtype; expected timestamptz; actual timestamptz; progress_date timestamptz; message_text text;
begin
  select * into fixture from oversight_fixture;
  select starts_at into expected from oversight_test_meetings where kind='nearest';
  perform set_config('request.jwt.claim.sub',fixture.lead_id::text,true);
  select meeting_starts_at into actual from public.get_campus_lead_oversight_projection_v2(fixture.campus_id)
    where counseling_case_id=fixture.case_id;
  select next_meeting_at into progress_date from public.get_counseling_oversight_progress(fixture.team_id)
    where counseling_case_id=fixture.case_id;
  if actual is distinct from expected or progress_date is distinct from expected then
    raise exception 'Same-campus Campus Lead next-meeting read failed';
  end if;
  message_text:=null;
  begin
    perform public.get_campus_lead_oversight_projection_v2(fixture.foreign_campus_id);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Not authorized%' then
    raise exception 'Cross-campus Campus Lead access was not denied: %',message_text;
  end if;
  insert into oversight_assertions values('Campus Lead same-campus access succeeds and cross-campus access is denied');
end
$campus_scope$;
reset role;

update public.case_session_meetings meeting
set completed_at=meeting.starts_at+interval '1 hour',completed_by=fixture.admin_id
from oversight_test_meetings test,oversight_fixture fixture
where test.kind in ('nearest','later') and meeting.id=test.meeting_id;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $none$
declare fixture oversight_fixture%rowtype; progress_date timestamptz; campus_date timestamptz;
begin
  select * into fixture from oversight_fixture;
  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  select next_meeting_at into progress_date from public.get_counseling_oversight_progress(fixture.team_id)
    where counseling_case_id=fixture.case_id;
  select meeting_starts_at into campus_date from public.get_campus_lead_oversight_projection_v2(fixture.campus_id)
    where counseling_case_id=fixture.case_id;
  if progress_date is not null or campus_date is not null then
    raise exception 'Completed/past/cancelled-only Case returned an upcoming date';
  end if;
  insert into oversight_assertions values('No eligible meeting returns null in both projections');
end
$none$;
reset role;

with moved_meeting as (
  select meeting.id,
         greatest(now()+interval '5 days',coalesce(max(previous.starts_at)+interval '1 day',now()+interval '5 days')) as starts_at
  from public.case_session_meetings meeting
  join oversight_test_meetings test on test.kind='cancelled' and test.meeting_id=meeting.id
  left join public.case_session_meetings previous
    on previous.counseling_case_id=meeting.counseling_case_id
    and previous.id<>meeting.id
    and (previous.case_session_id=meeting.case_session_id or previous.case_session_id is null)
  group by meeting.id
)
update public.case_session_meetings meeting
set starts_at=moved_meeting.starts_at,ends_at=moved_meeting.starts_at+interval '1 hour',
    cancelled_at=null,cancelled_by=null,calendar_sequence=meeting.calendar_sequence+1
from moved_meeting where meeting.id=moved_meeting.id;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $rescheduled$
declare fixture oversight_fixture%rowtype; expected timestamptz; progress_date timestamptz; campus_date timestamptz;
begin
  select * into fixture from oversight_fixture;
  select starts_at into expected from public.case_session_meetings
    where id=(select meeting_id from oversight_test_meetings where kind='cancelled');
  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  select next_meeting_at into progress_date from public.get_counseling_oversight_progress(fixture.team_id)
    where counseling_case_id=fixture.case_id;
  select meeting_starts_at into campus_date from public.get_campus_lead_oversight_projection_v2(fixture.campus_id)
    where counseling_case_id=fixture.case_id;
  if progress_date is distinct from expected or campus_date is distinct from expected then
    raise exception 'Rescheduled meeting did not become the nearest eligible meeting';
  end if;
  insert into oversight_assertions values('Rescheduled meeting becomes eligible in both projections');
end
$rescheduled$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $unauthorized$
declare fixture oversight_fixture%rowtype; message_text text;
begin
  select * into fixture from oversight_fixture;
  perform set_config('request.jwt.claim.sub',fixture.couple_id::text,true);
  message_text:=null;
  begin
    perform public.get_campus_lead_oversight_projection_v2(fixture.campus_id);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Not authorized%' then
    raise exception 'Unauthorized Couple projection access was not denied: %',message_text;
  end if;
  insert into oversight_assertions values('Unauthorized Couple projection access is denied');
end
$unauthorized$;
reset role;

select assertion from oversight_assertions order by assertion;
rollback;
