-- Rollback-only DEV runtime checks. Execute as one script; never commit results.
begin;
create temporary table retirement_test_results(test_id text primary key, result text, detail text) on commit drop;
grant select,insert on retirement_test_results to authenticated;

-- Synthetic IDs are transaction scoped. Existing active Counselor profiles satisfy group membership guards.
insert into public.groups(id,group_type,name,active) values
 ('a2000000-0000-4000-8000-000000000001','counselor_team','RT active fixture',true),
 ('a2000000-0000-4000-8000-000000000002','counselor_team','RT inactive fixture',false),
 ('a2000000-0000-4000-8000-000000000003','coach_team','RT Coach fixture',true);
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
 ('a2000000-0000-4000-8000-000000000001','171ee6ab-b27c-4091-9697-a2032672abb1');

set local request.jwt.claim.sub = '8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
set local role authenticated;

do $$ declare msg text; begin
  begin perform public.retire_counselor_team('a2000000-0000-4000-8000-000000000003'); exception when others then msg:=sqlerrm; end;
  if msg <> 'Counselor team not found' then raise exception 'A failed: %',coalesce(msg,'no error'); end if;
  insert into pg_temp.retirement_test_results values('A','PASS',msg);
  msg:=null;
  begin perform public.retire_counselor_team('a2000000-0000-4000-8000-000000000002'); exception when others then msg:=sqlerrm; end;
  if msg <> 'Counselor team is already retired' then raise exception 'B failed: %',coalesce(msg,'no error'); end if;
  if exists(select 1 from public.audit_events where entity_id='a2000000-0000-4000-8000-000000000002' and event_type='team.retired') then raise exception 'B partial audit'; end if;
  insert into pg_temp.retirement_test_results values('B','PASS',msg);
  begin insert into public.group_members(group_id,profile_id) values('a2000000-0000-4000-8000-000000000001','389b1357-0513-4986-aa8d-b475fae4ce86'); exception when others then raise exception 'F valid membership failed: %',sqlerrm; end;
  insert into pg_temp.retirement_test_results values('F','PASS','active Counselor membership inserted');
  begin insert into public.group_members(group_id,profile_id) values('a2000000-0000-4000-8000-000000000003','26e55e37-b4dd-42b0-8bdf-859e1045d465'); exception when others then raise exception 'J unrelated Coach membership failed: %',sqlerrm; end;
  insert into pg_temp.retirement_test_results values('J','PASS','Coach membership unaffected');
  begin perform public.retire_counselor_team('a2000000-0000-4000-8000-000000000001'); exception when others then raise exception 'eligible retirement failed: %',sqlerrm; end;
  if (select active from public.groups where id='a2000000-0000-4000-8000-000000000001') then raise exception 'retirement did not inactivate team'; end if;
  if (select count(*) from public.group_members where group_id='a2000000-0000-4000-8000-000000000001' and ended_at is null)<>0 then raise exception 'memberships not ended'; end if;
  insert into pg_temp.retirement_test_results values('H','PASS','retirement ended membership history');
  msg:=null;
  begin insert into public.group_members(group_id,profile_id) values('a2000000-0000-4000-8000-000000000001','533ea466-4238-4db6-96fc-f2e88f60a0b1'); exception when others then msg:=sqlerrm; end;
  if msg <> 'Retired Counselor teams cannot receive memberships or assignments' then raise exception 'H retired membership rejection failed: %',coalesce(msg,'no error'); end if;
  insert into pg_temp.retirement_test_results values('H2','PASS',msg);
end $$;

reset role;
select test_id,result,detail from retirement_test_results order by test_id;
rollback;
