-- Test G: valid Counselor assignment through the real RPC; all synthetic writes roll back.
begin;
create temporary table assignment_test_result(result jsonb) on commit drop;
grant select,insert on assignment_test_result to authenticated;
insert into public.groups(id,campus_id,group_type,name,active) values
 ('a3000000-0000-4000-8000-000000000001','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','Runtime Counselor Team',true),
 ('a3000000-0000-4000-8000-000000000002','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','couple','Runtime Couple Group',true);
insert into public.group_members(group_id,profile_id) values
 ('a3000000-0000-4000-8000-000000000001','171ee6ab-b27c-4091-9697-a2032672abb1'),
 ('a3000000-0000-4000-8000-000000000002','0b82ea1d-f906-4701-83a1-31e7914d9929'),
 ('a3000000-0000-4000-8000-000000000002','0bf0a75c-02d4-4a28-b42b-cd4b741f7aa0');
insert into public.counseling_cases(id,campus_id,couple_group_id,status,created_by)
 values('a3000000-0000-4000-8000-000000000003','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','a3000000-0000-4000-8000-000000000002','requested','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
set local request.jwt.claim.sub='8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
set local role authenticated;
do $$ declare aid uuid; begin
 aid := public.assign_counseling_case('a3000000-0000-4000-8000-000000000003','a3000000-0000-4000-8000-000000000001','counselor','Runtime assignment test');
 if aid is null then raise exception 'RPC returned no assignment ID'; end if;
 if not exists(select 1 from public.case_assignments where id=aid and counseling_case_id='a3000000-0000-4000-8000-000000000003' and assigned_group_id='a3000000-0000-4000-8000-000000000001' and assignment_type='counselor' and ended_at is null) then raise exception 'Assignment relationship assertion failed'; end if;
 if not exists(select 1 from public.audit_events where entity_id='a3000000-0000-4000-8000-000000000003' and event_type='case.assigned' and details->>'assignment_id'=aid::text) then raise exception 'Expected assignment audit missing'; end if;
 insert into pg_temp.assignment_test_result values(jsonb_build_object('result','PASS','assignment_id',aid,'case_id','a3000000-0000-4000-8000-000000000003','team_id','a3000000-0000-4000-8000-000000000001','trigger','accepted'));
end $$;
reset role;
select result from assignment_test_result;
rollback;
