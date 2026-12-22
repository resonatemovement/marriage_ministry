-- DEV rehearsal only: expand both pending migrations in dependency order at marker.
-- Execute this body inside one BEGIN/ROLLBACK; no Auth or provider calls.
begin;
-- APPROVED_PENDING_AND_MEMBER_ORDER_MIGRATIONS_SQL
create temporary table staff_verification(assertion text primary key, result text not null) on commit drop;
create temporary table staff_state(key text primary key, value text not null) on commit drop;
grant select, insert, update on staff_verification, staff_state to authenticated;
do $baseline$
declare
  steve uuid := 'db3d72cb-ada2-497a-8d2b-386eb51e7b66';
  peggy uuid := 'b022bce4-df39-4603-8ef4-11eae5d77aea';
  team uuid := '3521bf04-b546-47eb-aeb6-551502a206a7';
  unresolved integer;
begin
  if not exists(select 1 from public.invitations where id=steve and group_id=team and member_position=1)
    or not exists(select 1 from public.invitations where id=peggy and group_id=team and member_position=2)
    or not exists(select 1 from public.audit_events a join public.audit_events b on b.entity_id=peggy and b.event_type='invitation.created'
      where a.entity_id=steve and a.event_type='invitation.created' and a.id<b.id) then
    raise exception 'Steve/Peggy creation order backfill failed'; end if;
  insert into staff_verification values ('steve_before_peggy_audit_backfill','PASS');
  if exists(select 1 from public.invitations where intended_role='couple' and member_position is not null)
    or exists(select 1 from public.group_members m join public.groups g on g.id=m.group_id
      where g.group_type='couple' and m.member_position is not null) then
    raise exception 'Couple positions were overridden'; end if;
  insert into staff_verification values ('couple_gender_order_data_untouched','PASS');
  select count(*) into unresolved from (
    select g.id from public.groups g join public.group_members m on m.group_id=g.id and m.ended_at is null
    where g.group_type in ('campus_lead_team','coach_team','counselor_team')
      and not exists(select 1 from public.invitations i where i.group_id=g.id)
    group by g.id having count(*)=2 and count(distinct m.created_at)=1
  ) ambiguous;
  if unresolved<>2 or exists(select 1 from public.group_members where group_id in
    ('6a824c7b-7ffc-43c5-a35e-45f242c0ff16','ea2720b6-bca8-4a37-9430-6ab209cac001') and member_position is not null) then
    raise exception 'Ambiguous original order was guessed: % teams',unresolved; end if;
  insert into staff_verification values ('two_ambiguous_teams_unresolved','PASS');
  insert into staff_state values
    ('membership_hash',(select md5(string_agg(m.id::text||'/'||m.group_id||'/'||m.profile_id||'/'||coalesce(m.ended_at::text,''),',' order by m.id)) from public.group_members m)),
    ('assignment_hash',(select md5(string_agg(a.id::text||'/'||a.counseling_case_id||'/'||coalesce(a.assigned_group_id::text,'')||'/'||coalesce(a.ended_at::text,''),',' order by a.id)) from public.case_assignments a)),
    ('gender_hash',(select md5(string_agg(p.id::text||'/'||coalesce(p.gender,''),',' order by p.id)) from public.profiles p));
  insert into staff_state
  select item.key,item.value from public.profiles p,
    lateral (values ('registered_first',coalesce(p.first_name,'')),('registered_last',coalesce(p.last_name,'')),
      ('registered_phone',coalesce(p.phone,'')),('registered_gender',coalesce(p.gender,'')),
      ('registered_email',coalesce(p.email,''))) item(key,value)
  where p.id='26e55e37-b4dd-42b0-8bdf-859e1045d465';
  insert into staff_verification values ('membership_assignment_gender_baseline','PASS');
end;
$baseline$;
set local role authenticated;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $reorder$
declare denied boolean := false;
begin
  if not public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid],
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid]) then
    raise exception 'Admin reorder returned false'; end if;
  insert into staff_verification values ('admin_manual_reorder','PASS');
  begin perform public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid],
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid]);
  exception when others then denied := true; end;
  if not denied then raise exception 'Stale reorder accepted'; end if;
  insert into staff_verification values ('stale_reorder_denied','PASS');
end;
$reorder$;
reset role;
do $reorder_state$
begin
  if not exists(select 1 from public.invitations where id='db3d72cb-ada2-497a-8d2b-386eb51e7b66' and member_position=2)
    or not exists(select 1 from public.invitations where id='b022bce4-df39-4603-8ef4-11eae5d77aea' and member_position=1)
    or not exists(select 1 from public.audit_events where entity_type='group' and entity_id='3521bf04-b546-47eb-aeb6-551502a206a7'
      and event_type='team.members_reordered') then raise exception 'Reorder persistence or audit failed'; end if;
  insert into staff_verification values ('order_persisted_and_audited','PASS');
end;
$reorder_state$;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000000';
do $denial$
declare denied boolean := false;
begin
  begin perform public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid],
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid]);
  exception when others then denied := true; end;
  if not denied then raise exception 'Unauthorized reorder accepted'; end if;
  insert into staff_verification values ('unauthorized_reorder_denied','PASS');
end;
$denial$;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $restore$
begin
  if not public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid],
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid]) then
    raise exception 'Original order restore failed'; end if;
  insert into staff_verification values ('manual_order_restored_in_transaction','PASS');
end;
$restore$;
set local "request.jwt.claim.sub" = 'f8029bf4-178f-4b7d-9e2b-9d9823ae4754';
do $registered_edit$
declare denied boolean := false;
begin
  if not public.update_managed_member_details(
    '5367e55e-0753-457c-b1b5-054debc5f8c8','26e55e37-b4dd-42b0-8bdf-859e1045d465',
    (select value from staff_state where key='registered_first'),(select value from staff_state where key='registered_last'),
    (select value from staff_state where key='registered_phone'),(select value from staff_state where key='registered_gender'),
    (select value from staff_state where key='registered_email'),
    'RollbackGina',(select value from staff_state where key='registered_last'),
    (select value from staff_state where key='registered_phone'),(select value from staff_state where key='registered_gender')) then
    raise exception 'Same-campus registered edit returned false'; end if;
  insert into staff_verification values ('campus_lead_registered_edit','PASS');
  begin perform public.update_managed_member_details(
    '5367e55e-0753-457c-b1b5-054debc5f8c8','26e55e37-b4dd-42b0-8bdf-859e1045d465',
    (select value from staff_state where key='registered_first'),(select value from staff_state where key='registered_last'),
    (select value from staff_state where key='registered_phone'),(select value from staff_state where key='registered_gender'),
    (select value from staff_state where key='registered_email'),
    'Again',(select value from staff_state where key='registered_last'),
    (select value from staff_state where key='registered_phone'),(select value from staff_state where key='registered_gender'));
  exception when others then denied := true; end;
  if not denied then raise exception 'Stale registered edit accepted'; end if;
  insert into staff_verification values ('stale_registered_edit_denied','PASS');
  denied := false;
  begin perform public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid],
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid]);
  exception when others then denied := true; end;
  if not denied then raise exception 'Cross-campus Campus Lead reorder accepted'; end if;
  insert into staff_verification values ('cross_campus_reorder_denied','PASS');
end;
$registered_edit$;
set local "request.jwt.claim.sub" = '0317d343-cd99-473e-ad94-02fc79107da5';
do $lead_reorder$
begin
  if not public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid],
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid]) then
    raise exception 'Same-campus Campus Lead reorder returned false'; end if;
  insert into staff_verification values ('same_campus_lead_reorder','PASS');
end;
$lead_reorder$;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $final_restore$
begin
  perform public.reorder_staff_team_members('3521bf04-b546-47eb-aeb6-551502a206a7',
    array['b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid,'db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid],
    array['db3d72cb-ada2-497a-8d2b-386eb51e7b66'::uuid,'b022bce4-df39-4603-8ef4-11eae5d77aea'::uuid]);
end;
$final_restore$;
reset role;
do $unchanged$
begin
  if not exists(select 1 from public.profiles where id='26e55e37-b4dd-42b0-8bdf-859e1045d465' and first_name='RollbackGina')
    or not exists(select 1 from public.audit_events where entity_type='profile' and entity_id='26e55e37-b4dd-42b0-8bdf-859e1045d465' and event_type='profile.details_updated') then
    raise exception 'Registered edit or audit missing'; end if;
  insert into staff_verification values ('registered_edit_and_audit_verified','PASS');
  if (select value from staff_state where key='membership_hash') is distinct from
       (select md5(string_agg(m.id::text||'/'||m.group_id||'/'||m.profile_id||'/'||coalesce(m.ended_at::text,''),',' order by m.id)) from public.group_members m)
    or (select value from staff_state where key='assignment_hash') is distinct from
       (select md5(string_agg(a.id::text||'/'||a.counseling_case_id||'/'||coalesce(a.assigned_group_id::text,'')||'/'||coalesce(a.ended_at::text,''),',' order by a.id)) from public.case_assignments a)
    or (select value from staff_state where key='gender_hash') is distinct from
       (select md5(string_agg(p.id::text||'/'||coalesce(p.gender,''),',' order by p.id)) from public.profiles p) then
    raise exception 'Existing membership, assignment, or gender data changed'; end if;
  insert into staff_verification values ('existing_membership_assignment_gender_preserved','PASS');
end;
$unchanged$;
select jsonb_agg(jsonb_build_object('assertion',assertion,'result',result) order by assertion) as staff_assertions from staff_verification;
rollback;
