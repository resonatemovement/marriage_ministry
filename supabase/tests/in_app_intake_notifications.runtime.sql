-- Rollback-only runtime contract for the installed
-- 20261221214618_in_app_intake_notifications.sql migration.
-- The existing SQL Intake submission RPC does not send email.
begin;

create temporary table in_app_notification_runtime_fixture (
  campus_id uuid not null,
  other_campus_id uuid not null,
  campus_lead_id uuid not null,
  dual_role_lead_id uuid not null,
  outside_campus_lead_id uuid not null,
  admin_id uuid not null,
  other_admin_id uuid not null,
  request_a_id uuid,
  request_b_id uuid,
  lead_assignment_ids uuid[] not null,
  admin_topic_before integer not null,
  campus_topic_before integer not null,
  other_campus_topic_before integer not null,
  homework_before bigint not null
) on commit drop;

do $fixture$
declare
  target_campus uuid;
  target_lead uuid;
  second_lead uuid;
  other_campus uuid;
  outside_lead uuid;
  target_admin uuid;
  second_admin uuid;
begin
  select assignment.campus_id into target_campus
  from public.campus_lead_assignments assignment
  join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
  join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
  join public.campuses campus on campus.id = assignment.campus_id and campus.active
  where assignment.ended_at is null
    and not exists (select 1 from public.profile_roles admin_role where admin_role.profile_id = profile.id and admin_role.role in ('admin', 'super_admin'))
  group by assignment.campus_id
  having count(distinct assignment.profile_id) >= 2
  order by assignment.campus_id limit 1;

  select assignment.profile_id into target_lead
  from public.campus_lead_assignments assignment
  where assignment.campus_id = target_campus and assignment.ended_at is null
  order by assignment.profile_id limit 1;
  select assignment.profile_id into second_lead
  from public.campus_lead_assignments assignment
  where assignment.campus_id = target_campus and assignment.ended_at is null and assignment.profile_id <> target_lead
  order by assignment.profile_id limit 1;

  select campus.id into other_campus from public.campuses campus
  where campus.active and campus.id <> target_campus
    and exists (
      select 1 from public.campus_lead_assignments assignment
      join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
      join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
      where assignment.campus_id = campus.id and assignment.ended_at is null and assignment.profile_id <> target_lead
        and not exists (select 1 from public.profile_roles admin_role where admin_role.profile_id = profile.id and admin_role.role in ('admin', 'super_admin'))
    ) order by campus.id limit 1;

  select assignment.profile_id into outside_lead
  from public.campus_lead_assignments assignment
  join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
  join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
  where assignment.campus_id = other_campus and assignment.ended_at is null
    and assignment.profile_id <> target_lead and assignment.profile_id <> second_lead
    and not exists (select 1 from public.profile_roles admin_role where admin_role.profile_id = profile.id and admin_role.role in ('admin', 'super_admin'))
  order by assignment.profile_id limit 1;

  select profile.id into target_admin
  from public.profiles profile join public.profile_roles role on role.profile_id = profile.id
  where profile.status = 'active' and role.role in ('admin', 'super_admin')
  order by profile.id limit 1;
  select profile.id into second_admin
  from public.profiles profile join public.profile_roles role on role.profile_id = profile.id
  where profile.status = 'active' and role.role in ('admin', 'super_admin') and profile.id <> target_admin
  order by profile.id limit 1;
  if target_campus is null or target_lead is null or second_lead is null or other_campus is null
    or outside_lead is null or target_admin is null or second_admin is null then
    raise exception 'Required active Campus Lead, outside-campus Lead, Admin, or second Admin fixtures are unavailable';
  end if;

  insert into public.profile_roles(profile_id, role) values (second_lead, 'admin')
  on conflict (profile_id, role) do nothing;

  insert into in_app_notification_runtime_fixture values (
    target_campus, other_campus, target_lead, second_lead, outside_lead,
    target_admin, second_admin, null, null,
    (select array_agg(assignment.id) from public.campus_lead_assignments assignment where assignment.profile_id = target_lead and assignment.campus_id = target_campus and assignment.ended_at is null),
    (select count(*) from realtime.messages where topic = 'people:admin'),
    (select count(*) from realtime.messages where topic = 'people:campus:' || target_campus::text),
    (select count(*) from realtime.messages where topic = 'people:campus:' || other_campus::text),
    (select count(*) from public.in_app_notifications where notification_type = 'homework_reopened')
  );
end;
$fixture$;

grant select, update on in_app_notification_runtime_fixture to service_role;
grant select on in_app_notification_runtime_fixture to authenticated;

set local role service_role;
update in_app_notification_runtime_fixture fixture
set request_a_id = public.create_intake_request(jsonb_build_object(
  'relationship_status', 'married', 'wedding_date', null, 'campus_id', fixture.campus_id,
  'campus_other', null, 'currently_working_with_counselor', false,
  'requested_support', jsonb_build_array('lay_counselor'), 'goals', 'Rollback-only in-app notification request A.',
  'questions', null, 'referral_source', 'other', 'referral_source_other', 'Rollback-only verifier',
  'people', jsonb_build_array(
    jsonb_build_object('position', 'requester', 'first_name', 'Rollback', 'last_name', 'Requester A', 'gender', 'male', 'email', 'in-app-requester-a-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550101', 'city', 'Hayward', 'connections', jsonb_build_array('member')),
    jsonb_build_object('position', 'partner', 'first_name', 'Rollback', 'last_name', 'Partner A', 'gender', 'female', 'email', 'in-app-partner-a-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550102', 'city', 'Hayward', 'connections', jsonb_build_array('member'))
  )
));
update in_app_notification_runtime_fixture fixture
set request_b_id = public.create_intake_request(jsonb_build_object(
  'relationship_status', 'married', 'wedding_date', null, 'campus_id', fixture.campus_id,
  'campus_other', null, 'currently_working_with_counselor', false,
  'requested_support', jsonb_build_array('lay_counselor'), 'goals', 'Rollback-only in-app notification request B.',
  'questions', null, 'referral_source', 'other', 'referral_source_other', 'Rollback-only verifier',
  'people', jsonb_build_array(
    jsonb_build_object('position', 'requester', 'first_name', 'Rollback', 'last_name', 'Requester B', 'gender', 'male', 'email', 'in-app-requester-b-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550103', 'city', 'Hayward', 'connections', jsonb_build_array('member')),
    jsonb_build_object('position', 'partner', 'first_name', 'Rollback', 'last_name', 'Partner B', 'gender', 'female', 'email', 'in-app-partner-b-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550104', 'city', 'Hayward', 'connections', jsonb_build_array('member'))
  )
));
reset role;

do $recipient_assertions$
declare fixture in_app_notification_runtime_fixture%rowtype; expected_count integer; actual_count integer;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  select count(*) into expected_count from (
    select profile.id
    from public.profiles profile join public.profile_roles role on role.profile_id = profile.id
    where profile.status = 'active' and role.role in ('admin', 'super_admin')
    union
    select assignment.profile_id
    from public.campus_lead_assignments assignment
    join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
    join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
    where assignment.campus_id = fixture.campus_id and assignment.ended_at is null
  ) recipients;
  select count(*) into actual_count from public.in_app_notifications notification
  where notification.notification_type = 'new_intake_request' and notification.intake_request_id = fixture.request_a_id;
  if actual_count <> expected_count then raise exception 'New Intake recipient count mismatch: expected %, got %', expected_count, actual_count; end if;
  if (select count(distinct notification.recipient_profile_id) from public.in_app_notifications notification
      where notification.notification_type = 'new_intake_request' and notification.intake_request_id = fixture.request_a_id) <> actual_count then
    raise exception 'New Intake recipient deduplication failed for multi-role Campus Lead';
  end if;
  if exists (select 1 from public.in_app_notifications notification where notification.intake_request_id = fixture.request_a_id and notification.recipient_profile_id = fixture.outside_campus_lead_id) then
    raise exception 'Cross-campus Campus Lead received an Intake notification';
  end if;
  if exists (
    select 1 from public.in_app_notifications notification
    where notification.intake_request_id = fixture.request_a_id
      and not exists (select 1 from public.profile_roles role where role.profile_id = notification.recipient_profile_id and role.role in ('admin', 'super_admin', 'campus_lead'))
  ) then raise exception 'Non-staff role received a New Intake notification'; end if;
  if (select count(*) from public.in_app_notifications where notification_type = 'new_intake_request' and intake_request_id = fixture.request_a_id and recipient_profile_id = fixture.dual_role_lead_id) <> 1 then
    raise exception 'Multi-role Campus Lead received duplicate notification';
  end if;
end;
$recipient_assertions$;

-- Status changes and reopening do not re-run the INSERT-only notification
-- creation path; the unique request/recipient index protects retried inserts.
update public.intake_requests request set status = 'under_review'
where request.id = (select request_a_id from in_app_notification_runtime_fixture);
update public.intake_requests request set status = 'ready_for_review'
where request.id = (select request_a_id from in_app_notification_runtime_fixture);
do $idempotency$
declare fixture in_app_notification_runtime_fixture%rowtype;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  if (select count(*) from public.in_app_notifications where notification_type = 'new_intake_request' and intake_request_id = fixture.request_a_id)
    <> (select count(*) from public.in_app_notifications where notification_type = 'new_intake_request' and intake_request_id = fixture.request_b_id) then
    raise exception 'Intake status transition created a duplicate notification';
  end if;
end;
$idempotency$;
reset role;

set local role authenticated;
do $admin_read_assertions$
declare fixture in_app_notification_runtime_fixture%rowtype; page_count integer; unread_count bigint; changed_count integer;
  requester_name text; partner_name text; campus_name text; submitted_at timestamptz; destination text;
  cursor_created_at timestamptz; cursor_id uuid; next_page_count integer;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', fixture.admin_id::text, true);
  select count(*) into page_count from public.list_in_app_notification_page(fixture.admin_id, null, null, 50)
  where notification_type = 'new_intake_request' and intake_request_id in (fixture.request_a_id, fixture.request_b_id);
  select public.count_unread_in_app_notifications(fixture.admin_id) into unread_count;
  if page_count <> 2 or unread_count <> 2 then raise exception 'Admin feed/read count mismatch: page %, unread %', page_count, unread_count; end if;
  select feed.requester_name, feed.partner_name, feed.campus_name, feed.submitted_at, feed.destination_href
  into requester_name, partner_name, campus_name, submitted_at, destination
  from public.list_in_app_notification_page(fixture.admin_id, null, null, 50) feed
  where feed.intake_request_id = fixture.request_a_id;
  if requester_name <> 'Rollback Requester A' or partner_name <> 'Rollback Partner A'
    or submitted_at is null or campus_name is null or destination <> '/intake-requests/' || fixture.request_a_id::text then
    raise exception 'Authorized Intake detail projection is incomplete';
  end if;
  select feed.created_at, feed.id into cursor_created_at, cursor_id
  from public.list_in_app_notification_page(fixture.admin_id, null, null, 1) feed;
  select count(*) into next_page_count from public.list_in_app_notification_page(fixture.admin_id, cursor_created_at, cursor_id, 1);
  if next_page_count <> 1 then raise exception 'Notification history cursor did not return the next page'; end if;
  if not public.mark_in_app_notification_read((select id from public.in_app_notifications where recipient_profile_id = fixture.admin_id and intake_request_id = fixture.request_a_id)) then
    raise exception 'Recipient could not mark their Intake notification read';
  end if;
  if public.mark_in_app_notification_read((select id from public.in_app_notifications where recipient_profile_id = fixture.dual_role_lead_id and intake_request_id = fixture.request_a_id)) then
    raise exception 'Recipient marked another profile notification read';
  end if;
  select public.count_unread_in_app_notifications(fixture.admin_id) into unread_count;
  if unread_count <> 1 then raise exception 'Single read did not update only the owner unread count'; end if;
  select public.mark_all_in_app_notifications_read() into changed_count;
  if changed_count <> 1 then raise exception 'Mark All as Read updated %, expected one remaining notification', changed_count; end if;
  select public.count_unread_in_app_notifications(fixture.admin_id) into unread_count;
  if unread_count <> 0 then raise exception 'Mark All as Read left unread items'; end if;
  perform set_config('request.jwt.claim.sub', fixture.other_admin_id::text, true);
  select public.count_unread_in_app_notifications(fixture.other_admin_id) into unread_count;
  if unread_count <> 2 then raise exception 'Reading notifications changed another recipient state'; end if;

  perform set_config('realtime.topic', 'people:admin', true);
  if (select count(*) from realtime.messages where topic = 'people:admin' and event = 'in_app_notification_changed') = 0 then
    raise exception 'Admin did not receive payload-minimal private notification invalidation';
  end if;
end;
$admin_read_assertions$;

do $campus_scope_assertions$
declare fixture in_app_notification_runtime_fixture%rowtype; page_count integer;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  perform set_config('request.jwt.claim.sub', fixture.campus_lead_id::text, true);
  select count(*) into page_count from public.list_in_app_notification_page(fixture.campus_lead_id, null, null, 50)
  where notification_type = 'new_intake_request' and intake_request_id in (fixture.request_a_id, fixture.request_b_id);
  if page_count <> 2 then raise exception 'Same-campus Campus Lead could not read authorized Intakes'; end if;
  perform set_config('realtime.topic', 'people:campus:' || fixture.campus_id::text, true);
  if (select count(*) from realtime.messages where topic = 'people:campus:' || fixture.campus_id::text and event = 'in_app_notification_changed') = 0 then
    raise exception 'Authorized Campus Lead did not receive the private campus notification signal';
  end if;
  perform set_config('realtime.topic', 'people:campus:' || fixture.other_campus_id::text, true);
  if (select count(*) from realtime.messages where topic = 'people:campus:' || fixture.other_campus_id::text) <> 0 then
    raise exception 'Cross-campus private notification topic was visible';
  end if;
  perform set_config('request.jwt.claim.sub', fixture.outside_campus_lead_id::text, true);
  if (select count(*) from public.list_in_app_notification_page(fixture.outside_campus_lead_id, null, null, 50)
      where notification_type = 'new_intake_request') <> 0 then
    raise exception 'Campus Lead read another campus notification feed';
  end if;
end;
$campus_scope_assertions$;

reset role;
update public.campus_lead_assignments assignment
set ended_at = statement_timestamp()
where assignment.id in (select unnest(fixture.lead_assignment_ids) from in_app_notification_runtime_fixture fixture);
reset role;

set local role authenticated;
do $authorization_change$
declare fixture in_app_notification_runtime_fixture%rowtype;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  perform set_config('request.jwt.claim.sub', fixture.campus_lead_id::text, true);
  if (select count(*) from public.in_app_notifications where recipient_profile_id = fixture.campus_lead_id and intake_request_id = fixture.request_a_id) <> 0 then
    raise exception 'Campus Lead retained Intake detail access after campus authorization was removed';
  end if;
  if public.mark_in_app_notification_read((select id from public.in_app_notifications where recipient_profile_id = fixture.campus_lead_id and intake_request_id = fixture.request_a_id)) then
    raise exception 'Campus Lead read mutation remained allowed after campus authorization was removed';
  end if;
end;
$authorization_change$;
reset role;

update public.campus_lead_assignments assignment set ended_at = null
where assignment.id in (select unnest(fixture.lead_assignment_ids) from in_app_notification_runtime_fixture fixture);
reset role;

delete from public.profile_roles role
using in_app_notification_runtime_fixture fixture
where role.profile_id = fixture.campus_lead_id and role.role = 'campus_lead';
reset role;

set local role authenticated;
do $role_change$
declare fixture in_app_notification_runtime_fixture%rowtype;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  perform set_config('request.jwt.claim.sub', fixture.campus_lead_id::text, true);
  if (select count(*) from public.in_app_notifications where recipient_profile_id = fixture.campus_lead_id and intake_request_id = fixture.request_a_id) <> 0 then
    raise exception 'Campus Lead retained Intake detail access after role removal';
  end if;
end;
$role_change$;
reset role;

insert into public.profile_roles(profile_id, role)
select fixture.campus_lead_id, 'campus_lead' from in_app_notification_runtime_fixture fixture
on conflict (profile_id, role) do nothing;
reset role;

do $homework_compatibility$
declare fixture in_app_notification_runtime_fixture%rowtype; current_count bigint;
begin
  select * into fixture from in_app_notification_runtime_fixture;
  select count(*) into current_count from public.in_app_notifications where notification_type = 'homework_reopened';
  if current_count <> fixture.homework_before then raise exception 'Existing Homework notifications changed during Intake operations'; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'in_app_notifications') then
    raise exception 'Existing Homework notification Postgres Changes publication was removed';
  end if;
  if has_table_privilege('anon', 'public.in_app_notifications', 'select') or has_table_privilege('authenticated', 'public.in_app_notifications', 'insert') or has_table_privilege('authenticated', 'public.in_app_notifications', 'update') then
    raise exception 'Notification table grants permit anonymous read or direct authenticated mutation';
  end if;
  if not has_function_privilege('authenticated', 'public.list_in_app_notification_page(uuid,timestamptz,uuid,integer)', 'execute')
    or not has_function_privilege('authenticated', 'public.count_unread_in_app_notifications(uuid)', 'execute')
    or not has_function_privilege('authenticated', 'public.mark_all_in_app_notifications_read()', 'execute')
    or has_function_privilege('anon', 'public.count_unread_in_app_notifications(uuid)', 'execute') then
    raise exception 'Notification feed/count grants are not restricted to authenticated users';
  end if;
  if has_function_privilege('authenticated', 'private.create_new_intake_request_notifications()', 'execute') then
    raise exception 'Authenticated client can execute the notification creation trigger function';
  end if;
end;
$homework_compatibility$;
reset role;

set local role anon;
do $anonymous_denial$
begin
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  if has_function_privilege('anon', 'public.list_in_app_notification_page(uuid,timestamptz,uuid,integer)', 'execute')
    or has_function_privilege('anon', 'public.mark_all_in_app_notifications_read()', 'execute') then
    raise exception 'Anonymous role can call notification feed or mutation RPC';
  end if;
  begin
    perform public.mark_in_app_notification_read(gen_random_uuid());
    raise exception 'Anonymous notification mutation unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$anonymous_denial$;
reset role;

rollback;
