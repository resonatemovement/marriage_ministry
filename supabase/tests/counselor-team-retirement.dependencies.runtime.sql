-- Independent rollback-only blocker checks; execute as one SQL script.
begin;
create temporary table retirement_blocker_results(test_id text primary key,result text,detail text) on commit drop;
grant select,insert on retirement_blocker_results to authenticated;
insert into public.groups(id,campus_id,group_type,name,active) values
 ('a2000000-0000-4000-8000-000000000011','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','RT invitation blocker',true),
 ('a2000000-0000-4000-8000-000000000012','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','RT supervision blocker',true),
 ('a2000000-0000-4000-8000-000000000013','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','coach_team','RT supervisor coach',true);
-- Temporarily free existing Counselor fixtures for the uniqueness guard.
-- The outer test transaction rolls these membership endings back.
do $$ declare ended_count integer; begin
  update public.group_members m set ended_at=clock_timestamp() where m.profile_id in (    '171ee6ab-b27c-4091-9697-a2032672abb1'::uuid,
    '389b1357-0513-4986-aa8d-b475fae4ce86'::uuid)
    and m.ended_at is null and exists (select 1 from public.groups g where g.id=m.group_id and g.active and g.group_type='counselor_team');
  get diagnostics ended_count = row_count;
  if ended_count <> 2 then raise exception 'Expected to end 2 existing fixture memberships, got %',ended_count; end if;
end $$;
insert into public.group_members(group_id,profile_id) values
 ('a2000000-0000-4000-8000-000000000011','171ee6ab-b27c-4091-9697-a2032672abb1'),
 ('a2000000-0000-4000-8000-000000000012','389b1357-0513-4986-aa8d-b475fae4ce86');
insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by)
 values('retirement-fixture@example.test','Runtime','Fixture','counselor','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','a2000000-0000-4000-8000-000000000011','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
insert into public.supervision_assignments(coach_group_id,counselor_group_id,assigned_by)
 values('a2000000-0000-4000-8000-000000000013','a2000000-0000-4000-8000-000000000012','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
set local request.jwt.claim.sub='8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
set local role authenticated;
do $$ declare msg text; begin
 begin perform public.retire_counselor_team('a2000000-0000-4000-8000-000000000011'); exception when others then msg:=sqlerrm; end;
 if msg <> 'Team has pending invitations' then raise exception 'C failed: %',coalesce(msg,'no error'); end if;
 if not (select active from public.groups where id='a2000000-0000-4000-8000-000000000011') or (select count(*) from public.group_members where group_id='a2000000-0000-4000-8000-000000000011' and ended_at is null)<>1 or exists(select 1 from public.audit_events where entity_id='a2000000-0000-4000-8000-000000000011' and event_type='team.retired') then raise exception 'C failed atomic postconditions'; end if;
 insert into pg_temp.retirement_blocker_results values('C','PASS',msg);
 msg:=null; begin perform public.retire_counselor_team('a2000000-0000-4000-8000-000000000012'); exception when others then msg:=sqlerrm; end;
 if msg <> 'Team has active supervision or oversight assignments' then raise exception 'E failed: %',coalesce(msg,'no error'); end if;
 if not (select active from public.groups where id='a2000000-0000-4000-8000-000000000012') or (select count(*) from public.group_members where group_id='a2000000-0000-4000-8000-000000000012' and ended_at is null)<>1 or exists(select 1 from public.audit_events where entity_id='a2000000-0000-4000-8000-000000000012' and event_type='team.retired') then raise exception 'E failed atomic postconditions'; end if;
 insert into pg_temp.retirement_blocker_results values('E','PASS',msg);
end $$;
reset role;
select json_agg(retirement_blocker_results order by test_id) from retirement_blocker_results;
rollback;
