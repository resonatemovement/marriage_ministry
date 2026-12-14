-- Test I: retire synthetic team, then verify RPC and table trigger reject assignments.
-- All synthetic records and audit rows are rolled back at the end.
begin;
create temporary table retired_assignment_test_result(result jsonb) on commit drop;
grant select,insert on retired_assignment_test_result to authenticated;
insert into public.groups(id,campus_id,group_type,name,active) values
 ('a3100000-0000-4000-8000-000000000001','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','Runtime Retired Counselor Team',true),
 ('a3100000-0000-4000-8000-000000000002','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','couple','Runtime Assignment Couple',true);
-- Temporarily free existing Counselor fixtures for the uniqueness guard.
-- The outer test transaction rolls these membership endings back.
do $$ declare ended_count integer; begin
  update public.group_members m set ended_at=clock_timestamp() where m.profile_id in (    '171ee6ab-b27c-4091-9697-a2032672abb1'::uuid)
    and m.ended_at is null and exists (select 1 from public.groups g where g.id=m.group_id and g.active and g.group_type='counselor_team');
  get diagnostics ended_count = row_count;
  if ended_count <> 1 then raise exception 'Expected to end 1 existing fixture memberships, got %',ended_count; end if;
end $$;
insert into public.group_members(group_id,profile_id) values
 ('a3100000-0000-4000-8000-000000000001','171ee6ab-b27c-4091-9697-a2032672abb1'),
 ('a3100000-0000-4000-8000-000000000002','0b82ea1d-f906-4701-83a1-31e7914d9929'),
 ('a3100000-0000-4000-8000-000000000002','0bf0a75c-02d4-4a28-b42b-cd4b741f7aa0');
insert into public.counseling_cases(id,campus_id,couple_group_id,status,created_by)
 values('a3100000-0000-4000-8000-000000000003','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','a3100000-0000-4000-8000-000000000002','requested','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
set local request.jwt.claim.sub='8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
set local role authenticated;
do $$ declare rpc_msg text; begin
 if public.retire_counselor_team('a3100000-0000-4000-8000-000000000001') is not true then raise exception 'retirement RPC did not succeed'; end if;
 if (select active from public.groups where id='a3100000-0000-4000-8000-000000000001') then raise exception 'team did not become inactive'; end if;
 if (select count(*) from public.group_members where group_id='a3100000-0000-4000-8000-000000000001')<>1 or (select count(*) from public.group_members where group_id='a3100000-0000-4000-8000-000000000001' and ended_at is null)<>0 then raise exception 'membership history not preserved/ended'; end if;
 if not exists(select 1 from public.audit_events where entity_id='a3100000-0000-4000-8000-000000000001' and event_type='team.retired') then raise exception 'retirement audit missing'; end if;

 -- The public assignment RPC should reject the inactive target before inserting.
 rpc_msg:=null;
 begin perform public.assign_counseling_case('a3100000-0000-4000-8000-000000000003','a3100000-0000-4000-8000-000000000001','counselor','retired team test'); exception when others then rpc_msg:=sqlerrm; end;
 if rpc_msg <> 'Retired Counselor teams cannot receive memberships or assignments' then raise exception 'RPC rejection mismatch: %',coalesce(rpc_msg,'no error'); end if;
 if exists(select 1 from public.case_assignments where counseling_case_id='a3100000-0000-4000-8000-000000000003') or exists(select 1 from public.audit_events where entity_id='a3100000-0000-4000-8000-000000000003' and event_type='case.assigned') then raise exception 'RPC rejection left assignment/audit'; end if;

 if (select active from public.groups where id='a3100000-0000-4000-8000-000000000001') then raise exception 'team unexpectedly reactivated'; end if;
 insert into pg_temp.retired_assignment_test_result values(jsonb_build_object('result','PASS','retirement','succeeded','rpc_rejection',rpc_msg,'rpc_guard_source','assignment trigger','assignment_rows_after_rpc_rejection',0,'membership_history_rows',1));
end $$;
reset role;
do $$ declare trigger_msg text; begin
 trigger_msg:=null;
 begin insert into public.case_assignments(counseling_case_id,assigned_group_id,assignment_type,assigned_by)
   values('a3100000-0000-4000-8000-000000000003','a3100000-0000-4000-8000-000000000001','counselor','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
 exception when others then trigger_msg:=sqlerrm; end;
 if trigger_msg <> 'Retired Counselor teams cannot receive memberships or assignments' then raise exception 'Trigger rejection mismatch: %',coalesce(trigger_msg,'no error'); end if;
 if exists(select 1 from public.case_assignments where counseling_case_id='a3100000-0000-4000-8000-000000000003') then raise exception 'trigger rejection left assignment'; end if;
 update pg_temp.retired_assignment_test_result set result=result || jsonb_build_object('direct_trigger_rejection',trigger_msg,'assignment_rows_after_trigger_rejection',0);
end $$;
select result from retired_assignment_test_result;
rollback;
