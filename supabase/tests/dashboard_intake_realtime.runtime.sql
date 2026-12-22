-- Rollback-only contract. Run only after expanding the approved Dashboard
-- Realtime migration at the marker below. The existing submission RPC does
-- not call an email provider.
begin;
-- APPROVED_MIGRATION_SQL

create temporary table dashboard_intake_realtime_fixture (
  request_id uuid,
  campus_id uuid not null,
  other_campus_id uuid not null,
  campus_lead_id uuid not null,
  other_campus_lead_id uuid not null,
  admin_id uuid not null,
  unrelated_id uuid not null,
  admin_before integer not null,
  campus_before integer not null,
  other_campus_before integer not null
) on commit drop;

do $fixture$
declare
  selected_admin uuid;
  selected_lead uuid;
  selected_campus uuid;
  other_campus uuid;
  other_lead uuid;
  unrelated_profile uuid;
  admin_before integer;
  campus_before integer;
  other_campus_before integer;
begin
  select profile.id into selected_admin
  from public.profiles profile
  join public.profile_roles role on role.profile_id = profile.id
  where profile.status = 'active' and role.role in ('admin', 'super_admin')
  order by profile.id limit 1;

  select assignment.profile_id, assignment.campus_id into selected_lead, selected_campus
  from public.campus_lead_assignments assignment
  join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
  join public.campuses campus on campus.id = assignment.campus_id and campus.active
  join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
  where assignment.ended_at is null
    and not exists (select 1 from public.profile_roles admin_role where admin_role.profile_id = profile.id and admin_role.role in ('admin', 'super_admin'))
  order by assignment.profile_id, assignment.campus_id limit 1;

  select campus.id into other_campus from public.campuses campus
  where campus.active and campus.id <> selected_campus
    and not exists (select 1 from public.campus_lead_assignments scope where scope.profile_id = selected_lead and scope.campus_id = campus.id and scope.ended_at is null)
    and exists (
      select 1
      from public.campus_lead_assignments candidate
      join public.profiles candidate_profile on candidate_profile.id = candidate.profile_id and candidate_profile.status = 'active'
      join public.profile_roles candidate_role on candidate_role.profile_id = candidate_profile.id and candidate_role.role = 'campus_lead'
      where candidate.campus_id = campus.id and candidate.ended_at is null and candidate.profile_id <> selected_lead
        and not exists (
          select 1 from public.profile_roles admin_role
          where admin_role.profile_id = candidate_profile.id and admin_role.role in ('admin', 'super_admin')
        )
    )
  order by campus.id limit 1;

  select assignment.profile_id into other_lead
  from public.campus_lead_assignments assignment
  join public.profiles profile on profile.id = assignment.profile_id and profile.status = 'active'
  join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
  where assignment.campus_id = other_campus and assignment.ended_at is null and assignment.profile_id <> selected_lead
    and not exists (select 1 from public.profile_roles admin_role where admin_role.profile_id = profile.id and admin_role.role in ('admin', 'super_admin'))
  order by assignment.profile_id limit 1;

  select profile.id into unrelated_profile
  from public.profiles profile
  where profile.status = 'active'
    and exists (select 1 from public.profile_roles role where role.profile_id = profile.id and role.role in ('coach', 'counselor', 'couple'))
    and not exists (select 1 from public.profile_roles role where role.profile_id = profile.id and role.role in ('admin', 'super_admin', 'campus_lead'))
  order by profile.id limit 1;

  if selected_admin is null or selected_lead is null or selected_campus is null or other_campus is null or other_lead is null or unrelated_profile is null then
    raise exception 'Required Admin, Campus Lead, authorized campus, outside campus, or unrelated actor fixture is unavailable';
  end if;

  select count(*) into admin_before from realtime.messages where topic = 'people:admin';
  select count(*) into campus_before from realtime.messages where topic = 'people:campus:' || selected_campus::text;
  select count(*) into other_campus_before from realtime.messages where topic = 'people:campus:' || other_campus::text;

  insert into dashboard_intake_realtime_fixture values (
    null, selected_campus, other_campus, selected_lead, other_lead, selected_admin,
    unrelated_profile, admin_before, campus_before, other_campus_before
  );
end;
$fixture$;

grant select, update on dashboard_intake_realtime_fixture to service_role;
grant select on dashboard_intake_realtime_fixture to authenticated;
grant select on dashboard_intake_realtime_fixture to anon;
set local role service_role;
update dashboard_intake_realtime_fixture fixture
set request_id = public.create_intake_request(jsonb_build_object(
  'relationship_status', 'married', 'wedding_date', null, 'campus_id', fixture.campus_id,
  'campus_other', null, 'currently_working_with_counselor', false,
  'requested_support', jsonb_build_array('lay_counselor'), 'goals', 'Rollback-only Realtime verification request.',
  'questions', null, 'referral_source', 'other', 'referral_source_other', 'Rollback-only verifier',
  'people', jsonb_build_array(
    jsonb_build_object('position', 'requester', 'first_name', 'Rollback', 'last_name', 'Requester', 'gender', 'male', 'email', 'dashboard-requester-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550101', 'city', 'Hayward', 'connections', jsonb_build_array('member')),
    jsonb_build_object('position', 'partner', 'first_name', 'Rollback', 'last_name', 'Partner', 'gender', 'female', 'email', 'dashboard-partner-' || gen_random_uuid()::text || '@example.test', 'phone', '+15105550102', 'city', 'Hayward', 'connections', jsonb_build_array('member'))
  )
));
update public.intake_requests request set status = 'under_review'
where request.id = (select fixture.request_id from dashboard_intake_realtime_fixture fixture);
update public.intake_requests request set campus_id = fixture.other_campus_id
from dashboard_intake_realtime_fixture fixture where request.id = fixture.request_id;
reset role;

set local role authenticated;
do $access$
declare fixture dashboard_intake_realtime_fixture%rowtype;
  admin_after integer;
  campus_after integer;
  other_campus_after integer;
  outside_after integer;
  admin_topic_as_lead integer;
  outside_topic_as_lead integer;
  admin_topic_as_other_lead integer;
  anonymous_topic_count integer;
begin
  select * into fixture from dashboard_intake_realtime_fixture;
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  perform set_config('request.jwt.claim.sub', fixture.admin_id::text, true);
  perform set_config('realtime.topic', 'people:admin', true);
  select count(*) into admin_after from realtime.messages where topic = 'people:admin';
  perform set_config('realtime.topic', 'people:campus:' || fixture.campus_id::text, true);
  select count(*) into campus_after from realtime.messages where topic = 'people:campus:' || fixture.campus_id::text;
  if admin_after <= fixture.admin_before or campus_after <= fixture.campus_before then
    raise exception 'Admin did not receive organization and campus invalidations for Intake insert/status/campus changes';
  end if;

  perform set_config('request.jwt.claim.sub', fixture.campus_lead_id::text, true);
  perform set_config('realtime.topic', 'people:campus:' || fixture.campus_id::text, true);
  select count(*) into campus_after from realtime.messages where topic = 'people:campus:' || fixture.campus_id::text;
  perform set_config('realtime.topic', 'people:admin', true);
  select count(*) into admin_topic_as_lead from realtime.messages where topic = 'people:admin';
  perform set_config('realtime.topic', 'people:campus:' || fixture.other_campus_id::text, true);
  select count(*) into outside_topic_as_lead from realtime.messages where topic = 'people:campus:' || fixture.other_campus_id::text;
  if campus_after <= fixture.campus_before or admin_topic_as_lead <> 0 or outside_topic_as_lead <> 0 then
    raise exception 'Campus Lead topic assertion failed (authorized %, admin %, outside %, baseline %)', campus_after, admin_topic_as_lead, outside_topic_as_lead, fixture.campus_before;
  end if;

  perform set_config('request.jwt.claim.sub', fixture.other_campus_lead_id::text, true);
  perform set_config('realtime.topic', 'people:campus:' || fixture.other_campus_id::text, true);
  select count(*) into other_campus_after from realtime.messages where topic = 'people:campus:' || fixture.other_campus_id::text;
  perform set_config('realtime.topic', 'people:admin', true);
  select count(*) into admin_topic_as_other_lead from realtime.messages where topic = 'people:admin';
  if other_campus_after <= fixture.other_campus_before or admin_topic_as_other_lead <> 0 then
    raise exception 'New-campus Lead did not receive only the authorized campus invalidation';
  end if;

  perform set_config('request.jwt.claim.sub', fixture.unrelated_id::text, true);
  perform set_config('realtime.topic', 'people:admin', true);
  select count(*) into outside_after from realtime.messages where topic in (
    'people:admin', 'people:campus:' || fixture.campus_id::text, 'people:campus:' || fixture.other_campus_id::text
  );
  if outside_after <> 0 then raise exception 'Unrelated actor read a Dashboard invalidation topic'; end if;
end;
$access$;
reset role;

set local role anon;
do $anonymous_access$
declare
  anonymous_topic_count integer;
begin
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('realtime.topic', 'people:admin', true);
  select count(*) into anonymous_topic_count from realtime.messages
  where topic in (
    'people:admin',
    'people:campus:' || (select campus_id::text from dashboard_intake_realtime_fixture),
    'people:campus:' || (select other_campus_id::text from dashboard_intake_realtime_fixture)
  );
  if anonymous_topic_count <> 0 then
    raise exception 'Anonymous role read a private Dashboard invalidation topic';
  end if;
end;
$anonymous_access$;
reset role;

-- Split campus membership is projected through the existing authoritative
-- helper and must be present once per authorized campus, never duplicated.
set local role authenticated;
do $couple_scope$
declare
  lead_id uuid;
  campus_id uuid;
  split_couple_id uuid;
  projected_count integer;
begin
  select campus_lead_id into lead_id from dashboard_intake_realtime_fixture;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', lead_id::text, true);
  select scope.campus_id into campus_id from public.campus_lead_assignments scope
  where scope.profile_id = lead_id and scope.ended_at is null order by scope.campus_id limit 1;

  select projection.couple_group_id into split_couple_id
  from public.get_campus_lead_oversight_projection_v2(campus_id) projection
  where (select count(*) from public.get_authorized_couple_campuses(array[projection.couple_group_id])) > 1
  order by projection.couple_group_id limit 1;

  if split_couple_id is not null then
    select count(*) into projected_count
    from public.get_campus_lead_oversight_projection_v2(campus_id) projection
    where projection.couple_group_id = split_couple_id;
    if projected_count <> 1 then raise exception 'Split-campus Couple was not deduplicated in the authorized oversight projection'; end if;
    if (select count(*) from public.get_authorized_couple_campuses(array[split_couple_id])) < 2 then
      raise exception 'Split-campus Couple affiliations were not returned by the authorized projection';
    end if;
  else
    raise notice 'No active multi-campus Couple in this Lead scope; affiliation fixture assertion is deferred';
  end if;
end;
$couple_scope$;
reset role;

rollback;
