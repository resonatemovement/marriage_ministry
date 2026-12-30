-- Link an in-app notice to the durable completion-cycle identity.  The
-- completion row already snapshots the authorized Counselor-of-record and its
-- active eligible member IDs, so this trigger reuses that canonical recipient
-- projection for both email and inbox delivery.
alter table public.in_app_notifications
  add column homework_completion_notification_id uuid
    references public.homework_completion_notifications(id) on delete restrict;

alter table public.in_app_notifications
  drop constraint in_app_notifications_type_valid,
  add constraint in_app_notifications_type_valid check (
    (notification_type = 'homework_reopened'
      and title = 'Homework Reopened'
      and case_session_id is not null
      and intake_request_id is null
      and homework_completion_notification_id is null)
    or (notification_type = 'homework_completed'
      and title = 'Homework Completed'
      and case_session_id is not null
      and intake_request_id is null
      and homework_completion_notification_id is not null)
    or (notification_type = 'new_intake_request'
      and title = 'New Intake Request'
      and case_session_id is null
      and intake_request_id is not null
      and homework_completion_notification_id is null)
  );

create unique index in_app_notifications_homework_completion_recipient_unique_idx
  on public.in_app_notifications (recipient_profile_id, homework_completion_notification_id)
  where notification_type = 'homework_completed';

create or replace function private.create_homework_completion_in_app_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  couple_group_id uuid;
  session_name text;
  couple_display_name text;
begin
  -- Only a valid, queued canonical completion cycle may create notices.
  if new.status <> 'pending'
    or new.recipient_assignment_id is null
    or new.recipient_group_id is null
    or cardinality(new.recipient_profile_ids) not between 1 and 2 then
    return new;
  end if;

  select counseling_case.couple_group_id, case_session.title
  into couple_group_id, session_name
  from public.counseling_cases counseling_case
  join public.case_sessions case_session
    on case_session.counseling_case_id = counseling_case.id
  where counseling_case.id = new.counseling_case_id
    and case_session.id = new.case_session_id;
  if couple_group_id is null or nullif(btrim(session_name), '') is null then return new; end if;

  -- Keep Couple display names aligned with the shared rule: male-first only
  -- when the pair has one male and one female; otherwise persisted member
  -- order then profile ID supplies a stable fallback.
  select string_agg(person.display_name, ' & ' order by
    person.gender_order, person.member_position nulls last, person.profile_id)
  into couple_display_name
  from (
    select profile.id as profile_id,
      nullif(btrim(concat_ws(' ', nullif(btrim(profile.first_name), ''), nullif(btrim(profile.last_name), ''))), '') as display_name,
      membership.member_position,
      case
        when count(*) filter (where profile.gender = 'male') over () = 1
          and count(*) filter (where profile.gender = 'female') over () = 1
          and profile.gender = 'female' then 1
        else 0
      end as gender_order
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple_group_id and membership.ended_at is null
  ) person
  where person.display_name is not null;
  if couple_display_name is null then return new; end if;

  insert into public.in_app_notifications (
    recipient_profile_id,
    notification_type,
    title,
    message,
    case_session_id,
    homework_completion_notification_id
  )
  select distinct profile.id,
    'homework_completed',
    'Homework Completed',
    couple_display_name || ' have completed their Homework for ' || btrim(session_name) || '.',
    new.case_session_id,
    new.id
  from unnest(new.recipient_profile_ids) as recipient(profile_id)
  join public.profiles profile on profile.id = recipient.profile_id
  where private.homework_completion_delivery_profile_is_eligible(
    new.counseling_case_id,
    new.assignment_revision_id,
    new.recipient_assignment_id,
    new.recipient_group_id,
    profile.id
  )
  on conflict (recipient_profile_id, homework_completion_notification_id)
    where notification_type = 'homework_completed'
    do nothing;

  return new;
end;
$$;
revoke all on function private.create_homework_completion_in_app_notifications() from public, anon, authenticated, service_role;

create trigger create_homework_completion_in_app_notifications
after insert on public.homework_completion_notifications
for each row execute function private.create_homework_completion_in_app_notifications();

-- Homework completion recipients are staff, so send them to the authorized
-- Case Homework tab rather than the Couple-only Session route used by reopen
-- notices. The case-session join remains under the invoker's RLS scope.
create or replace function public.list_in_app_notification_page(
  target_profile_id uuid default null,
  target_before_created_at timestamptz default null,
  target_before_id uuid default null,
  target_limit integer default 20
)
returns table (
  id uuid,
  notification_type text,
  title text,
  message text,
  case_session_id uuid,
  intake_request_id uuid,
  created_at timestamptz,
  read_at timestamptz,
  requester_name text,
  partner_name text,
  campus_name text,
  submitted_at timestamptz,
  destination_href text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  recipient_id uuid := coalesce(target_profile_id, auth.uid());
begin
  if auth.uid() is null
    or (recipient_id <> auth.uid() and not private.current_user_has_role(array['super_admin']::public.app_role[]))
    or ((target_before_created_at is null) <> (target_before_id is null)) then
    raise exception 'Notifications are unavailable';
  end if;

  return query
  select notification.id,
    notification.notification_type,
    notification.title,
    notification.message,
    notification.case_session_id,
    notification.intake_request_id,
    notification.created_at,
    notification.read_at,
    people.requester_name,
    people.partner_name,
    coalesce(campus.name, request.campus_other),
    request.submitted_at,
    case
      when notification.notification_type = 'new_intake_request'
        then '/intake-requests/' || notification.intake_request_id::text
      when notification.notification_type = 'homework_reopened'
        then '/workspace/sessions/' || notification.case_session_id::text || '?tab=homework'
      when notification.notification_type = 'homework_completed' and case_session.id is not null
        then '/workspace/cases/' || case_session.counseling_case_id::text || '?tab=homework'
      else null
    end
  from public.in_app_notifications notification
  left join public.intake_requests request on request.id = notification.intake_request_id
  left join public.campuses campus on campus.id = request.campus_id
  left join public.case_sessions case_session on case_session.id = notification.case_session_id
  left join lateral (
    select
      max(concat_ws(' ', person.first_name, person.last_name)) filter (where person.person_position = 'requester') as requester_name,
      max(concat_ws(' ', person.first_name, person.last_name)) filter (where person.person_position = 'partner') as partner_name
    from public.intake_request_people person
    where person.intake_request_id = notification.intake_request_id
  ) people on true
  where notification.recipient_profile_id = recipient_id
    and (
      target_before_created_at is null
      or (notification.created_at, notification.id) < (target_before_created_at, target_before_id)
    )
  order by notification.created_at desc, notification.id desc
  limit greatest(1, least(coalesce(target_limit, 20), 50));
end;
$$;
revoke all on function public.list_in_app_notification_page(uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.list_in_app_notification_page(uuid, timestamptz, uuid, integer) to authenticated;
