alter table public.case_session_meetings
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references public.profiles(id) on delete restrict,
  add column calendar_sequence integer not null default floor(extract(epoch from now()))::integer,
  add constraint case_session_meetings_cancellation_shape check ((cancelled_at is null) = (cancelled_by is null)),
  add constraint case_session_meetings_calendar_sequence_nonnegative check (calendar_sequence >= 0);

update public.case_session_meetings
set calendar_sequence = floor(extract(epoch from now()))::integer;

create or replace function private.protect_cancelled_meeting_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cancelled_at is not null and new.cancelled_at is not null
    and old.completed_at is null and new.completed_at is not null then
    raise exception 'A cancelled Meeting must be rescheduled before Session completion';
  end if;
  return new;
end;
$$;
revoke all on function private.protect_cancelled_meeting_completion() from public, anon, authenticated;
create trigger protect_cancelled_meeting_completion
before update of completed_at on public.case_session_meetings
for each row execute function private.protect_cancelled_meeting_completion();

create or replace function public.schedule_initial_case_meeting(
  target_case_id uuid,
  target_starts_at timestamptz,
  target_ends_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  meeting_id uuid;
  prior_status public.case_status;
begin
  if not (
    private.current_user_can_manage_counseling_case(target_case_id)
    or (private.current_user_has_role(array['super_admin']::public.app_role[])
      and exists (select 1 from public.counseling_cases counseling_case where counseling_case.id = target_case_id))
  ) then raise exception 'Not authorized'; end if;
  if target_ends_at <= target_starts_at then raise exception 'Enter a valid meeting time'; end if;

  select counseling_case.status into prior_status
  from public.counseling_cases counseling_case
  where counseling_case.id = target_case_id and counseling_case.closed_at is null
  for update;
  if not found then raise exception 'This counseling case is closed or unavailable'; end if;
  if prior_status not in ('matched', 'active') then raise exception 'This counseling case must be matched before scheduling the Initial Meeting'; end if;
  if exists (select 1 from public.case_sessions couple_session where couple_session.counseling_case_id = target_case_id) then
    raise exception 'The initial meeting is already complete';
  end if;

  select meeting.id into meeting_id
  from public.case_session_meetings meeting
  where meeting.counseling_case_id = target_case_id and meeting.session_id is null
  for update;
  if meeting_id is null then
    insert into public.case_session_meetings(counseling_case_id, starts_at, ends_at, location, scheduled_by)
    values(target_case_id, target_starts_at, target_ends_at, 'In person', actor)
    returning id into meeting_id;
  else
    update public.case_session_meetings
    set starts_at = target_starts_at,
        ends_at = target_ends_at,
        scheduled_by = actor,
        calendar_sequence = case when cancelled_at is not null or (starts_at, ends_at) is distinct from (target_starts_at, target_ends_at)
          then greatest(calendar_sequence + 1, floor(extract(epoch from clock_timestamp()))::integer) else calendar_sequence end,
        cancelled_at = null,
        cancelled_by = null
    where id = meeting_id;
  end if;

  if prior_status = 'matched' then
    update public.counseling_cases set status = 'active' where id = target_case_id and status = 'matched';
  end if;
  return meeting_id;
end;
$$;

create or replace function public.schedule_followup_case_session_meeting(
  target_case_session_id uuid,
  target_starts_at timestamptz,
  target_ends_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  transition_at timestamptz := now();
  target_case_id uuid;
  current_session public.case_sessions%rowtype;
  current_meeting public.case_session_meetings%rowtype;
  new_meeting_id uuid;
begin
  select counseling_case_id into target_case_id from public.case_sessions where id = target_case_session_id;
  if target_case_id is null or not (
    private.current_user_can_manage_counseling_case(target_case_id)
    or (private.current_user_has_role(array['super_admin']::public.app_role[])
      and exists (select 1 from public.counseling_cases counseling_case where counseling_case.id = target_case_id))
  ) then raise exception 'Not authorized'; end if;
  if target_ends_at <= target_starts_at then raise exception 'Enter a valid meeting time'; end if;
  perform 1 from public.counseling_cases where id = target_case_id and closed_at is null for update;
  if not found then raise exception 'This counseling case is closed or unavailable'; end if;
  select * into current_session from public.case_sessions
  where id = target_case_session_id and counseling_case_id = target_case_id and status = 'active'
  for update;
  if not found then raise exception 'The Couple Session is no longer active'; end if;

  select * into current_meeting from public.case_session_meetings
  where case_session_id = target_case_session_id and session_id = current_session.session_id
    and completed_at is null and cancelled_at is null
  order by created_at desc, id desc limit 1 for update;
  if found then
    update public.case_session_meetings set completed_at = transition_at, completed_by = actor where id = current_meeting.id;
  end if;

  insert into public.case_session_meetings(counseling_case_id, session_id, case_session_id, starts_at, ends_at, location, scheduled_by)
  values(target_case_id, current_session.session_id, target_case_session_id, target_starts_at, target_ends_at, 'In person', actor)
  returning id into new_meeting_id;
  return new_meeting_id;
end;
$$;

create or replace function public.reschedule_case_session_meeting(
  target_meeting_id uuid,
  target_starts_at timestamptz,
  target_ends_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid(); target_case_id uuid;
begin
  if target_ends_at <= target_starts_at then raise exception 'Enter a valid meeting time'; end if;
  select meeting.counseling_case_id into target_case_id
  from public.case_session_meetings meeting
  join public.case_sessions couple_session on couple_session.id = meeting.case_session_id
  where meeting.id = target_meeting_id and couple_session.status = 'active'
    and meeting.completed_at is null
    and meeting.id = (
      select upcoming.id from public.case_session_meetings upcoming
      where upcoming.case_session_id = couple_session.id and upcoming.completed_at is null
      order by upcoming.created_at desc, upcoming.id desc limit 1
    )
  for update of meeting, couple_session;
  if not found or not (
    private.current_user_can_manage_counseling_case(target_case_id)
    or (private.current_user_has_role(array['super_admin']::public.app_role[])
      and exists (select 1 from public.counseling_cases counseling_case where counseling_case.id = target_case_id))
  ) then raise exception 'Not authorized'; end if;
  update public.case_session_meetings
  set starts_at = target_starts_at,
      ends_at = target_ends_at,
      scheduled_by = actor,
      calendar_sequence = greatest(calendar_sequence + 1, floor(extract(epoch from clock_timestamp()))::integer),
      cancelled_at = null,
      cancelled_by = null
  where id = target_meeting_id;
  return target_meeting_id;
end;
$$;

create or replace function public.cancel_case_session_meeting(target_meeting_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_case_id uuid;
  target_meeting public.case_session_meetings%rowtype;
begin
  if actor is null then raise exception 'Not authorized'; end if;
  perform public.assert_view_as_writes_allowed();
  select meeting.counseling_case_id into target_case_id
  from public.case_session_meetings meeting where meeting.id = target_meeting_id;
  if target_case_id is null or not (
    private.current_user_can_manage_counseling_case(target_case_id)
    or (private.current_user_has_role(array['super_admin']::public.app_role[])
      and exists (select 1 from public.counseling_cases counseling_case where counseling_case.id = target_case_id))
  ) then raise exception 'Not authorized'; end if;
  perform 1 from public.counseling_cases
  where id = target_case_id and closed_at is null for update;
  if not found then raise exception 'This counseling case is closed or unavailable'; end if;

  select * into target_meeting from public.case_session_meetings
  where id = target_meeting_id and counseling_case_id = target_case_id
    and completed_at is null and cancelled_at is null
  for update;
  if not found then raise exception 'Only a current scheduled Meeting can be cancelled'; end if;
  if target_meeting.session_id is null then
    if exists (select 1 from public.case_sessions where counseling_case_id = target_case_id) then
      raise exception 'The Initial Meeting is already complete';
    end if;
  elsif not exists (
    select 1 from public.case_sessions couple_session
    where couple_session.id = target_meeting.case_session_id
      and couple_session.counseling_case_id = target_case_id and couple_session.status = 'active'
  ) or target_meeting.id <> (
    select latest.id from public.case_session_meetings latest
    where latest.case_session_id = target_meeting.case_session_id and latest.completed_at is null
    order by latest.created_at desc, latest.id desc limit 1
  ) then
    raise exception 'Only the current scheduled Meeting can be cancelled';
  end if;

  update public.case_session_meetings
  set cancelled_at = clock_timestamp(),
      cancelled_by = actor,
      calendar_sequence = greatest(calendar_sequence + 1, floor(extract(epoch from clock_timestamp()))::integer)
  where id = target_meeting_id;
  return target_meeting_id;
end;
$$;

revoke all on function public.cancel_case_session_meeting(uuid) from public, anon, authenticated;
grant execute on function public.cancel_case_session_meeting(uuid) to authenticated;
comment on function public.cancel_case_session_meeting(uuid) is
  'Cancels one current scheduled Initial or Couple Session Meeting, preserving its original calendar identity for Resend cancellation notices.';
