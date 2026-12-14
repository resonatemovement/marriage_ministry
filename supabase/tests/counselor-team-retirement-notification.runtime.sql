-- Test D: a pending recipient delivery blocks retirement of its Counselor team.
-- All fixtures are synthetic, transaction-scoped, and rolled back.
begin;
create temporary table notification_retirement_fixture_ids(target_assignment_id uuid) on commit drop;
create temporary table notification_retirement_test_result(result jsonb) on commit drop;
grant select,insert on notification_retirement_fixture_ids,notification_retirement_test_result to authenticated;
create function pg_temp.notification_retirement_state(target_group_id uuid, parent_notification_id uuid, delivery_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
select jsonb_build_object(
  'team_active', (select active from public.groups where id = target_group_id),
  'active_members', (select count(*)::int from public.group_members where group_id = target_group_id and ended_at is null),
  'historical_assignments', (select count(*)::int from public.case_assignments where assigned_group_id = target_group_id and ended_at is not null),
  'parent_failed', (select count(*) = 1 from public.homework_completion_notifications where id = parent_notification_id and status = 'failed'),
  'parent_pending', (select count(*) = 1 from public.homework_completion_notifications where id = parent_notification_id and status = 'pending'),
  'delivery_delivered', (select count(*) = 1 from public.homework_completion_notification_deliveries where id = delivery_id and status = 'delivered'),
  'delivery_pending', (select count(*) = 1 from public.homework_completion_notification_deliveries where id = delivery_id and status = 'pending'),
  'retirement_audit_rows', (select count(*)::int from public.audit_events where entity_id = target_group_id and event_type = 'team.retired')
);
$$;

insert into public.groups(id,campus_id,group_type,name,active) values
 ('a3200000-0000-4000-8000-000000000001','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','Runtime Notification Blocker Team',true),
 ('a3200000-0000-4000-8000-000000000002','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','counselor_team','Runtime Replacement Counselor Team',true),
 ('a3200000-0000-4000-8000-000000000003','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','couple','Runtime Notification Blocker Couple',true);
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
 ('a3200000-0000-4000-8000-000000000001','171ee6ab-b27c-4091-9697-a2032672abb1'),
 ('a3200000-0000-4000-8000-000000000002','389b1357-0513-4986-aa8d-b475fae4ce86'),
 ('a3200000-0000-4000-8000-000000000003','0b82ea1d-f906-4701-83a1-31e7914d9929'),
 ('a3200000-0000-4000-8000-000000000003','0bf0a75c-02d4-4a28-b42b-cd4b741f7aa0');
insert into public.counseling_cases(id,campus_id,couple_group_id,status,created_by)
values('a3200000-0000-4000-8000-000000000004','7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca','a3200000-0000-4000-8000-000000000003','requested','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');

-- Minimal synthetic Homework/session chain for the notification's required FKs.
insert into public.sessions(id,title,status,created_by,published_at)
values('a3200000-0000-4000-8000-000000000005','Runtime notification fixture','published','8a6cbcc9-5d81-4ffc-a0ae-404154c30050',clock_timestamp());
insert into public.homeworks(id,session_id)
values('a3200000-0000-4000-8000-000000000006','a3200000-0000-4000-8000-000000000005');
insert into public.homework_versions(id,homework_id,status,version_number,created_by,published_at)
values('a3200000-0000-4000-8000-000000000007','a3200000-0000-4000-8000-000000000006','published',1,'8a6cbcc9-5d81-4ffc-a0ae-404154c30050',clock_timestamp());
insert into public.homework_assignments(id,homework_id,counseling_case_id,assigned_by)
values('a3200000-0000-4000-8000-000000000008','a3200000-0000-4000-8000-000000000006','a3200000-0000-4000-8000-000000000004','8a6cbcc9-5d81-4ffc-a0ae-404154c30050');
insert into public.homework_assignment_revisions(id,homework_assignment_id,homework_version_id)
values('a3200000-0000-4000-8000-000000000009','a3200000-0000-4000-8000-000000000008','a3200000-0000-4000-8000-000000000007');
insert into public.case_sessions(id,counseling_case_id,session_id,actual_sequence,template_sequence_number,title,status,
 homework_assignment_revision_id,material_released_at,homework_released_at,activated_at,activated_by)
values('a3200000-0000-4000-8000-00000000000a','a3200000-0000-4000-8000-000000000004','a3200000-0000-4000-8000-000000000005',1,1,'Runtime notification fixture','active',
 'a3200000-0000-4000-8000-000000000009',now(),now(),now(),'8a6cbcc9-5d81-4ffc-a0ae-404154c30050');

set local request.jwt.claim.sub='8a6cbcc9-5d81-4ffc-a0ae-404154c30050';
set local role authenticated;
do $$ declare target_assignment uuid; unassigned boolean; begin
 target_assignment:=public.assign_counseling_case('a3200000-0000-4000-8000-000000000004','a3200000-0000-4000-8000-000000000001','counselor','Notification blocker fixture');
 if not exists(select 1 from public.case_assignments where id=target_assignment and ended_at is null) then raise exception 'target assignment creation failed'; end if;
 unassigned:=public.unassign_counseling_case('a3200000-0000-4000-8000-000000000003','End synthetic assignment before notification blocker test');
 if unassigned is not true then raise exception 'valid unassignment lifecycle transition failed'; end if;
 if not exists(select 1 from public.case_assignments where id=target_assignment and ended_at is not null and end_reason='End synthetic assignment before notification blocker test') then raise exception 'target assignment history was not ended by unassignment RPC'; end if;
 if exists(select 1 from public.case_assignments where assigned_group_id='a3200000-0000-4000-8000-000000000001' and ended_at is null) then raise exception 'unrelated active assignment blocker remains'; end if;
 insert into pg_temp.notification_retirement_fixture_ids values(target_assignment);
end $$;
reset role;

-- Insert a terminal parent so the AFTER INSERT enqueue trigger does not seed
-- deliverable work; then add the exact pending delivery dependency. Nothing here
-- calls an email dispatcher, webhook, cron job, or provider API.
insert into public.homework_completion_notifications(
 id,case_session_id,counseling_case_id,assignment_revision_id,completion_cycle,partner_progress_ids,
 recipient_assignment_id,recipient_group_id,recipient_profile_ids,status,status_code,provider_idempotency_key)
values('a3200000-0000-4000-8000-00000000000b','a3200000-0000-4000-8000-00000000000a','a3200000-0000-4000-8000-000000000004',
 'a3200000-0000-4000-8000-000000000009',1,
 array['0b82ea1d-f906-4701-83a1-31e7914d9929'::uuid,'0bf0a75c-02d4-4a28-b42b-cd4b741f7aa0'::uuid],
 (select target_assignment_id from notification_retirement_fixture_ids),'a3200000-0000-4000-8000-000000000001',
 array['171ee6ab-b27c-4091-9697-a2032672abb1'::uuid],'failed','runtime_fixture_parent_terminal','runtime-test/a320-notification');
insert into public.homework_completion_notification_deliveries(
 id,notification_id,recipient_assignment_id,recipient_group_id,recipient_profile_id,status,next_attempt_at,provider_idempotency_key)
values('a3200000-0000-4000-8000-00000000000c','a3200000-0000-4000-8000-00000000000b',
 (select target_assignment_id from notification_retirement_fixture_ids),'a3200000-0000-4000-8000-000000000001',
 '171ee6ab-b27c-4091-9697-a2032672abb1','pending',clock_timestamp(),'runtime-test/a320-delivery');

set local role authenticated;
do $$ declare msg text; before_state jsonb; after_state jsonb; begin
 if exists(select 1 from public.case_assignments where assigned_group_id='a3200000-0000-4000-8000-000000000001' and ended_at is null) then raise exception 'active assignment blocker remains'; end if;
 before_state:=pg_temp.notification_retirement_state('a3200000-0000-4000-8000-000000000001','a3200000-0000-4000-8000-00000000000b','a3200000-0000-4000-8000-00000000000c');
 if before_state->>'delivery_pending' <> 'true' then raise exception 'pending notification delivery fixture missing'; end if;
 msg:=null;
 begin perform public.retire_counselor_team('a3200000-0000-4000-8000-000000000001'); exception when others then msg:=sqlerrm; end;
 if msg <> 'Team has pending notification workflows' then raise exception 'Test D rejection mismatch: %',coalesce(msg,'no error'); end if;
 after_state:=pg_temp.notification_retirement_state('a3200000-0000-4000-8000-000000000001','a3200000-0000-4000-8000-00000000000b','a3200000-0000-4000-8000-00000000000c');
 if after_state->>'team_active' <> 'true' then raise exception 'team was partially retired'; end if;
 if after_state->>'active_members' <> before_state->>'active_members' then raise exception 'team membership changed'; end if;
 if after_state->>'historical_assignments' <> before_state->>'historical_assignments' then raise exception 'historical assignment changed'; end if;
 if after_state->>'parent_failed' <> before_state->>'parent_failed' then raise exception 'parent notification changed'; end if;
 if after_state->>'delivery_pending' <> before_state->>'delivery_pending' then raise exception 'pending delivery changed'; end if;
 if after_state->>'retirement_audit_rows' <> '0' then raise exception 'partial retirement audit created'; end if;
 insert into pg_temp.notification_retirement_test_result values(jsonb_build_object('result','PASS','blocking_table','homework_completion_notification_deliveries','blocking_predicate','recipient_group_id matches target and status = pending','expected_error','Team has pending notification workflows','actual_error',msg,'active_assignments_before_retirement',0,'memberships_unchanged',true,'historical_assignment_preserved',true,'notification_and_delivery_unchanged',true,'retirement_audit_rows',0));

end $$;
reset role;

-- Isolate the parent-notification branch: keep the parent pending and its
-- synthetic child terminal. These direct synthetic state changes are rolled
-- back with the outer transaction and do not invoke a provider or dispatcher.
update public.homework_completion_notification_deliveries
  set status='delivered',status_code='runtime_test_terminal',next_attempt_at=null
  where id='a3200000-0000-4000-8000-00000000000c';
update public.homework_completion_notifications
  set status='pending',status_code='runtime_test_parent_pending',next_attempt_at=clock_timestamp()
  where id='a3200000-0000-4000-8000-00000000000b';
set local role authenticated;
do $$ declare msg text; before_state jsonb; after_state jsonb; begin
 before_state:=pg_temp.notification_retirement_state('a3200000-0000-4000-8000-000000000001','a3200000-0000-4000-8000-00000000000b','a3200000-0000-4000-8000-00000000000c');
 if before_state->>'parent_pending' <> 'true' or before_state->>'delivery_delivered' <> 'true' then raise exception 'parent-notification isolation state was not established'; end if;
 msg:=null;
 begin perform public.retire_counselor_team('a3200000-0000-4000-8000-000000000001'); exception when others then msg:=sqlerrm; end;
 if msg <> 'Team has pending notification workflows' then raise exception 'parent notification rejection mismatch: %',coalesce(msg,'no error'); end if;
 after_state:=pg_temp.notification_retirement_state('a3200000-0000-4000-8000-000000000001','a3200000-0000-4000-8000-00000000000b','a3200000-0000-4000-8000-00000000000c');
 if after_state->>'team_active' <> 'true' or after_state->>'parent_pending' <> 'true' or after_state->>'delivery_delivered' <> 'true' then raise exception 'parent blocker changed target or notification state'; end if;
 if after_state->>'active_members' <> before_state->>'active_members' or after_state->>'historical_assignments' <> before_state->>'historical_assignments' then raise exception 'parent blocker changed membership or assignment history'; end if;
 if after_state->>'retirement_audit_rows' <> '0' then raise exception 'parent blocker created a retirement audit'; end if;
 insert into pg_temp.notification_retirement_test_result values(jsonb_build_object('result','PASS','blocking_table','homework_completion_notifications','blocking_predicate','recipient_group_id matches target and status = pending while its delivery is terminal','expected_error','Team has pending notification workflows','actual_error',msg,'active_assignments_before_retirement',0,'memberships_unchanged',true,'historical_assignment_preserved',true,'notification_and_delivery_unchanged',true,'retirement_audit_rows',0));
end $$;
reset role;
select result from notification_retirement_test_result;
rollback;
