-- Extend the existing recipient-scoped inbox for staff Intake notifications.
-- Intake notifications contain only a secure request reference; details are
-- resolved through the currently authorized Intake read model.
alter table public.in_app_notifications
  alter column case_session_id drop not null,
  add column intake_request_id uuid references public.intake_requests(id) on delete restrict;

alter table public.in_app_notifications
  drop constraint in_app_notifications_type_valid,
  drop constraint in_app_notifications_title_valid,
  add constraint in_app_notifications_type_valid check (
    (notification_type = 'homework_reopened'
      and title = 'Homework Reopened'
      and case_session_id is not null
      and intake_request_id is null)
    or (notification_type = 'new_intake_request'
      and title = 'New Intake Request'
      and case_session_id is null
      and intake_request_id is not null)
  );

create unique index in_app_notifications_new_intake_recipient_unique_idx
  on public.in_app_notifications (recipient_profile_id, intake_request_id)
  where notification_type = 'new_intake_request';

create or replace function private.current_user_can_read_in_app_notification(target_notification_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.in_app_notifications notification
    where notification.id = target_notification_id
      and notification.recipient_profile_id = (select auth.uid())
      and (
        notification.notification_type <> 'new_intake_request'
        or exists (
          select 1
          from public.intake_requests request
          where request.id = notification.intake_request_id
            and (
              private.current_user_has_role(array['admin', 'super_admin']::public.app_role[])
              or (
                private.current_user_has_role(array['campus_lead']::public.app_role[])
                and private.current_user_oversees_campus(request.campus_id)
              )
            )
        )
      )
  );
$$;
revoke all on function private.current_user_can_read_in_app_notification(uuid) from public, anon;
grant execute on function private.current_user_can_read_in_app_notification(uuid) to authenticated;

drop policy in_app_notifications_recipient_read on public.in_app_notifications;
create policy in_app_notifications_recipient_read
  on public.in_app_notifications for select to authenticated
  using (
    recipient_profile_id = (select auth.uid())
    and private.current_user_can_read_in_app_notification(id)
  );

create or replace function private.create_new_intake_request_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_admin_recipient boolean;
  has_campus_lead_recipient boolean := false;
begin
  select exists (
    select 1
    from public.profiles profile
    join public.profile_roles role on role.profile_id = profile.id
    where profile.status = 'active'
      and role.role in ('admin', 'super_admin')
  ) into has_admin_recipient;

  if new.campus_id is not null then
    select exists (
      select 1
      from public.campus_lead_assignments assignment
      join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
      join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
      join public.campuses campus on campus.id = assignment.campus_id and campus.active
      where assignment.campus_id = new.campus_id and assignment.ended_at is null
    ) into has_campus_lead_recipient;
  end if;

  insert into public.in_app_notifications (
    recipient_profile_id, notification_type, title, message, intake_request_id
  )
  select recipient.profile_id,
    'new_intake_request',
    'New Intake Request',
    'A new Intake Request is ready for review.',
    new.id
  from (
    select profile.id as profile_id
    from public.profiles profile
    join public.profile_roles role on role.profile_id = profile.id
    where profile.status = 'active' and role.role in ('admin', 'super_admin')
    union
    select assignment.profile_id
    from public.campus_lead_assignments assignment
    join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
    join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
    join public.campuses campus on campus.id = assignment.campus_id and campus.active
    where new.campus_id is not null
      and assignment.campus_id = new.campus_id
      and assignment.ended_at is null
  ) recipient
  on conflict (recipient_profile_id, intake_request_id)
    where notification_type = 'new_intake_request'
    do nothing;

  if has_admin_recipient then
    perform private.send_people_realtime_signal('people:admin', 'in_app_notification_changed');
  end if;
  if has_campus_lead_recipient then
    perform private.send_people_realtime_signal(
      'people:campus:' || new.campus_id::text,
      'in_app_notification_changed'
    );
  end if;
  return new;
end;
$$;
revoke all on function private.create_new_intake_request_notifications() from public, anon, authenticated;

drop trigger if exists create_new_intake_request_notifications on public.intake_requests;
create trigger create_new_intake_request_notifications
after insert on public.intake_requests
for each row execute function private.create_new_intake_request_notifications();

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
      else null
    end
  from public.in_app_notifications notification
  left join public.intake_requests request on request.id = notification.intake_request_id
  left join public.campuses campus on campus.id = request.campus_id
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

create or replace function public.count_unread_in_app_notifications(target_profile_id uuid default null)
returns bigint
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  recipient_id uuid := coalesce(target_profile_id, auth.uid());
  unread_count bigint;
begin
  if auth.uid() is null
    or (recipient_id <> auth.uid() and not private.current_user_has_role(array['super_admin']::public.app_role[])) then
    raise exception 'Notifications are unavailable';
  end if;
  select count(*) into unread_count
  from public.in_app_notifications notification
  where notification.recipient_profile_id = recipient_id and notification.read_at is null;
  return unread_count;
end;
$$;
revoke all on function public.count_unread_in_app_notifications(uuid) from public, anon;
grant execute on function public.count_unread_in_app_notifications(uuid) to authenticated;

create or replace function public.mark_in_app_notification_read(target_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  notification public.in_app_notifications%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authorized'; end if;
  select * into notification
  from public.in_app_notifications current_notification
  where current_notification.id = target_notification_id
    and current_notification.recipient_profile_id = (select auth.uid())
  for update;
  if not found or not private.current_user_can_read_in_app_notification(notification.id) then return false; end if;
  if notification.read_at is not null then return false; end if;

  update public.in_app_notifications
  set read_at = statement_timestamp()
  where id = notification.id and recipient_profile_id = (select auth.uid()) and read_at is null;
  if not found then return false; end if;

  if notification.notification_type = 'new_intake_request' then
    if private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]) then
      perform private.send_people_realtime_signal('people:admin', 'in_app_notification_changed');
    else
      perform private.send_people_realtime_signal(
        'people:campus:' || (select request.campus_id::text from public.intake_requests request where request.id = notification.intake_request_id),
        'in_app_notification_changed'
      );
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.mark_in_app_notification_read(uuid) from public, anon;
grant execute on function public.mark_in_app_notification_read(uuid) to authenticated;

create or replace function public.mark_all_in_app_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_count integer;
  target_campus_ids uuid[] := array[]::uuid[];
  target_campus_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authorized'; end if;

  with changed as (
    update public.in_app_notifications notification
    set read_at = statement_timestamp()
    where notification.recipient_profile_id = (select auth.uid())
      and notification.read_at is null
      and private.current_user_can_read_in_app_notification(notification.id)
    returning notification.notification_type, notification.intake_request_id
  )
  select count(*)::integer,
    coalesce(array_agg(distinct request.campus_id) filter (
      where changed.notification_type = 'new_intake_request' and request.campus_id is not null
    ), array[]::uuid[])
  into changed_count, target_campus_ids
  from changed
  left join public.intake_requests request on request.id = changed.intake_request_id;

  if cardinality(target_campus_ids) > 0 then
    if private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]) then
      perform private.send_people_realtime_signal('people:admin', 'in_app_notification_changed');
    else
      foreach target_campus_id in array target_campus_ids loop
        perform private.send_people_realtime_signal(
          'people:campus:' || target_campus_id::text,
          'in_app_notification_changed'
        );
      end loop;
    end if;
  end if;
  return changed_count;
end;
$$;
revoke all on function public.mark_all_in_app_notifications_read() from public, anon;
grant execute on function public.mark_all_in_app_notifications_read() to authenticated;
