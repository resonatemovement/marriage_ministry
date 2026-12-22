-- Rollback-only DEV rehearsal. Expand the marker with the prepared migration
-- and execute the complete file as one linked database transaction.
begin;
-- SUPERVISION_CAMPUS_MIGRATION_SQL

create temporary table supervision_campus_assertions(assertion text primary key, result text not null) on commit drop;
grant select, insert on supervision_campus_assertions to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','10af93d1-20c0-4fd7-948e-22ef36d39da7',true);

do $verify$
declare
  admin_id uuid := '10af93d1-20c0-4fd7-948e-22ef36d39da7';
  super_admin_id uuid := '8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
  coach_hayward uuid;
  counselor_hayward uuid;
  counselor_fremont uuid;
  couple_id uuid;
  assignment_id uuid;
begin
  select g.id into coach_hayward from public.groups g
    join public.campuses c on c.id=g.campus_id
    join public.group_members m on m.group_id=g.id and m.ended_at is null
    join public.profiles p on p.id=m.profile_id
    where g.active and g.group_type='coach_team' and c.name='Hayward'
      and p.first_name='Adam' and p.last_name='West' limit 1;
  select g.id into counselor_hayward from public.groups g
    join public.campuses c on c.id=g.campus_id
    join public.group_members m on m.group_id=g.id and m.ended_at is null
    join public.profiles p on p.id=m.profile_id
    where g.active and g.group_type='counselor_team' and c.name='Hayward'
      and p.first_name='Steve' and p.last_name='Rogers' limit 1;
  select g.id into counselor_fremont from public.groups g
    join public.campuses c on c.id=g.campus_id
    join public.group_members m on m.group_id=g.id and m.ended_at is null
    join public.profiles p on p.id=m.profile_id
    where g.active and g.group_type='counselor_team' and c.name='Fremont'
      and p.first_name='John' and p.last_name='Wu' limit 1;
  select p.id into couple_id from public.profile_roles r join public.profiles p on p.id=r.profile_id
    where r.role='couple' limit 1;
  if coach_hayward is null or counselor_hayward is null or counselor_fremont is null or couple_id is null then
    raise exception 'Required existing DEV team or authorization fixture is unavailable';
  end if;

  assignment_id := public.assign_counselor_coach_supervision(counselor_hayward, coach_hayward);
  if assignment_id is null then raise exception 'Same-campus Admin assignment returned no identifier'; end if;
  insert into supervision_campus_assertions values ('admin_same_campus_assignment','PASS');

  begin
    perform public.assign_counselor_coach_supervision(counselor_fremont, coach_hayward);
    raise exception 'cross-campus assignment unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Coach and Counselor teams must share a campus' then raise; end if;
  end;
  insert into supervision_campus_assertions values ('hayward_coach_to_fremont_john_wu_denied','PASS');

  perform set_config('request.jwt.claim.sub',super_admin_id::text,true);
  assignment_id := public.assign_counselor_coach_supervision(counselor_hayward, coach_hayward);
  if assignment_id is null then raise exception 'Same-campus Super Admin assignment returned no identifier'; end if;
  insert into supervision_campus_assertions values ('super_admin_same_campus_assignment','PASS');

  perform set_config('request.jwt.claim.sub',couple_id::text,true);
  begin
    perform public.assign_counselor_coach_supervision(counselor_hayward, coach_hayward);
    raise exception 'unauthorized assignment unexpectedly succeeded';
  exception when others then
    if sqlerrm not like 'Only an Admin or Super Admin%' then raise; end if;
  end;
  insert into supervision_campus_assertions values ('couple_assignment_denied','PASS');
end;
$verify$;

select * from supervision_campus_assertions order by assertion;
rollback;
