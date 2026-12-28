-- Rollback-only contract for the approved meeting cancellation migration.
-- Calls public RPCs under role contexts; never sends mail.
begin;

create temporary table meeting_cancellation_fixtures on commit drop as
with active_super_admin as (
  select administrator.id
  from public.profiles administrator
  join public.profile_roles role_row
    on role_row.profile_id=administrator.id and role_row.role='super_admin'
  where administrator.status='active'
    and not exists (
      select 1 from private.super_admin_view_sessions view_session
      where view_session.actor_profile_id=administrator.id and view_session.status='active'
        and view_session.expires_at>now() and view_session.absolute_expires_at>now()
    )
  order by administrator.id limit 1
), candidates as (
  select meeting.id, meeting.counseling_case_id, meeting.case_session_id,
         meeting.session_id, meeting.starts_at, meeting.ends_at, meeting.calendar_sequence,
         counseling_case.couple_group_id, meeting.session_id is null as is_initial,
         row_number() over (partition by (meeting.session_id is null) order by meeting.starts_at,meeting.id) as fixture_rank
  from public.case_session_meetings meeting
  join public.counseling_cases counseling_case
    on counseling_case.id=meeting.counseling_case_id and counseling_case.closed_at is null
  where meeting.completed_at is null and meeting.cancelled_at is null
    and (
      (meeting.session_id is null and not exists (
        select 1 from public.case_sessions couple_session
        where couple_session.counseling_case_id=meeting.counseling_case_id
      ))
      or
      (meeting.session_id is not null and exists (
        select 1 from public.case_sessions couple_session
        where couple_session.id=meeting.case_session_id and couple_session.session_id=meeting.session_id
          and couple_session.counseling_case_id=meeting.counseling_case_id and couple_session.status='active'
      ) and meeting.id=(
        select latest.id from public.case_session_meetings latest
        where latest.case_session_id=meeting.case_session_id and latest.completed_at is null
        order by latest.created_at desc,latest.id desc limit 1
      ))
    )
), fixtures as (
  select actor.id as super_admin_id, candidate.id as meeting_id,
         candidate.counseling_case_id as case_id, candidate.is_initial,
         candidate.starts_at as starts_at_before, candidate.ends_at as ends_at_before,
         candidate.calendar_sequence as sequence_before,
         couple_member.profile_id as couple_id
  from active_super_admin actor
  cross join candidates candidate
  join lateral (
    select membership.profile_id
    from public.group_members membership
    join public.profiles couple on couple.id=membership.profile_id and couple.status='active'
    join public.profile_roles couple_role on couple_role.profile_id=couple.id and couple_role.role='couple'
    where membership.group_id=candidate.couple_group_id and membership.ended_at is null
    order by membership.member_position limit 1
  ) couple_member on true
  where candidate.fixture_rank=1
)
select fixtures.*, (select count(*) from public.notification_deliveries) as delivery_count_before
from fixtures;

grant select on meeting_cancellation_fixtures to authenticated,anon;
create temporary table meeting_cancellation_assertions(assertion text not null) on commit drop;
grant insert,select on meeting_cancellation_assertions to authenticated,anon;

do $fixture_assertion$
begin
  if (select count(*) from meeting_cancellation_fixtures)<>2
    or not exists(select 1 from meeting_cancellation_fixtures where is_initial)
    or not exists(select 1 from meeting_cancellation_fixtures where not is_initial) then
    raise exception 'Active Super Admin and eligible Initial plus subsequent Meeting fixtures are required';
  end if;
  insert into meeting_cancellation_assertions values('Initial and subsequent fixtures are available');
end
$fixture_assertion$;

-- Authenticated Super Admin cancels an Initial and a subsequent Meeting.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $authorized_cancellation$
declare fixture meeting_cancellation_fixtures%rowtype; changed public.case_session_meetings%rowtype;
begin
  for fixture in select * from meeting_cancellation_fixtures order by is_initial desc loop
    perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
    if public.cancel_case_session_meeting(fixture.meeting_id)<>fixture.meeting_id then
      raise exception 'Cancellation returned another Meeting';
    end if;
    select * into changed from public.case_session_meetings where id=fixture.meeting_id;
    if changed.cancelled_at is null or changed.cancelled_by<>fixture.super_admin_id then
      raise exception 'Cancellation timestamp or actor was not recorded';
    end if;
    if changed.starts_at<>fixture.starts_at_before or changed.ends_at<>fixture.ends_at_before then
      raise exception 'Cancellation changed original meeting details';
    end if;
    if changed.calendar_sequence<=fixture.sequence_before or changed.completed_at is not null then
      raise exception 'Cancellation sequence did not advance or meeting completion changed';
    end if;
  end loop;
  if (select count(*) from public.notification_deliveries)<>
    (select max(delivery_count_before) from meeting_cancellation_fixtures) then
    raise exception 'Cancellation RPC unexpectedly created delivery attempts';
  end if;
  insert into meeting_cancellation_assertions values('Authorized Initial and subsequent cancellation preserves details and advances sequence without creating delivery rows');
end
$authorized_cancellation$;

-- Repeated cancellation is denied and cannot increment sequence again.
do $duplicate_cancellation$
declare fixture meeting_cancellation_fixtures%rowtype; sequence_after integer; message_text text;
begin
  for fixture in select * from meeting_cancellation_fixtures loop
    select calendar_sequence into sequence_after from public.case_session_meetings where id=fixture.meeting_id;
    message_text:=null;
    begin
      perform public.cancel_case_session_meeting(fixture.meeting_id);
    exception when others then message_text:=sqlerrm;
    end;
    if message_text is null or message_text not like '%Only a current scheduled Meeting%' then
      raise exception 'Duplicate cancellation was not denied: %',message_text;
    end if;
    if (select calendar_sequence from public.case_session_meetings where id=fixture.meeting_id)<>sequence_after then
      raise exception 'Duplicate cancellation advanced calendar sequence';
    end if;
  end loop;
  insert into meeting_cancellation_assertions values('Duplicate cancellations are denied without sequence changes');
end
$duplicate_cancellation$;

-- Existing scheduling/rescheduling RPCs reactivate cancelled rows and preserve ordering.
do $reschedule_compatibility$
declare fixture meeting_cancellation_fixtures%rowtype; sequence_cancelled integer; expected_start timestamptz; changed public.case_session_meetings%rowtype; returned_id uuid;
begin
  for fixture in select * from meeting_cancellation_fixtures loop
    perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
    select calendar_sequence into sequence_cancelled from public.case_session_meetings where id=fixture.meeting_id;
    expected_start:=greatest(fixture.starts_at_before+interval '1 day',now()+interval '2 days');
    if fixture.is_initial then
      returned_id:=public.schedule_initial_case_meeting(fixture.case_id,expected_start,expected_start+interval '1 hour');
    else
      returned_id:=public.reschedule_case_session_meeting(fixture.meeting_id,expected_start,expected_start+interval '1 hour');
    end if;
    if returned_id<>fixture.meeting_id then raise exception 'Existing schedule/reschedule RPC returned another Meeting'; end if;
    select * into changed from public.case_session_meetings where id=fixture.meeting_id;
    if changed.cancelled_at is not null or changed.cancelled_by is not null or changed.starts_at<>expected_start then
      raise exception 'Existing schedule/reschedule RPC did not reactivate the Meeting';
    end if;
    if changed.calendar_sequence<=sequence_cancelled then
      raise exception 'Existing schedule/reschedule RPC did not advance calendar sequence';
    end if;
  end loop;
  if (select count(*) from public.notification_deliveries)<>
    (select max(delivery_count_before) from meeting_cancellation_fixtures) then
    raise exception 'Schedule/reschedule RPC unexpectedly created delivery attempts';
  end if;
  insert into meeting_cancellation_assertions values('Existing initial scheduling and subsequent rescheduling reactivate with a higher calendar sequence');
end
$reschedule_compatibility$;

-- Unrelated Couple cannot cancel a care team's scheduled Meeting.
do $unauthorized_cancellation$
declare fixture meeting_cancellation_fixtures%rowtype; message_text text;
begin
  select * into fixture from meeting_cancellation_fixtures limit 1;
  perform set_config('request.jwt.claim.sub',fixture.couple_id::text,true);
  message_text:=null;
  begin
    perform public.cancel_case_session_meeting(fixture.meeting_id);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Not authorized%' then
    raise exception 'Unrelated Couple cancellation was not denied: %',message_text;
  end if;
  insert into meeting_cancellation_assertions values('Unrelated Couple cancellation is denied');
end
$unauthorized_cancellation$;
reset role;

-- View As write guard is verified using a transaction-scoped session row.
do $view_as_fixture$
declare fixture meeting_cancellation_fixtures%rowtype;
begin
  select * into fixture from meeting_cancellation_fixtures limit 1;
  insert into private.super_admin_view_sessions(
    actor_profile_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at
  ) values (
    fixture.super_admin_id,fixture.couple_id,'couple','active',now(),now(),now()+interval '20 minutes',now()+interval '60 minutes'
  );
end
$view_as_fixture$;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $view_as_denial$
declare fixture meeting_cancellation_fixtures%rowtype; message_text text;
begin
  select * into fixture from meeting_cancellation_fixtures limit 1;
  perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
  message_text:=null;
  begin
    perform public.cancel_case_session_meeting(fixture.meeting_id);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Application changes are disabled while viewing as another user%' then
    raise exception 'View As cancellation was not denied: %',message_text;
  end if;
  insert into meeting_cancellation_assertions values('View As cancellation is denied');
end
$view_as_denial$;
reset role;

-- Anonymous callers lack EXECUTE. The complete contract rolls back below.
set local role anon;
do $anonymous_denial$
declare fixture meeting_cancellation_fixtures%rowtype; message_text text;
begin
  select * into fixture from meeting_cancellation_fixtures limit 1;
  message_text:=null;
  begin
    perform public.cancel_case_session_meeting(fixture.meeting_id);
  exception when insufficient_privilege then message_text:='permission denied';
  end;
  if message_text is null then raise exception 'Anonymous cancellation call was allowed'; end if;
  insert into meeting_cancellation_assertions values('Anonymous cancellation is denied');
end
$anonymous_denial$;
reset role;

select assertion from meeting_cancellation_assertions order by assertion;
rollback;
