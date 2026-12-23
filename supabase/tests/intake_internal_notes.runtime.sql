-- Rollback-only authenticated contract for Intake Internal Notes.
-- Run only in an explicit transaction and finish with ROLLBACK.
begin;

do $$
declare
  rpc_name text;
  rpc_oid regprocedure;
  source text;
  config text[];
  is_definer boolean;
begin
  foreach rpc_name in array array[
    'public.get_intake_notes(uuid,timestamptz,uuid,integer)',
    'public.create_intake_note(uuid,text,uuid)',
    'public.update_intake_note(uuid,text,timestamptz)',
    'public.delete_intake_note(uuid)'
  ] loop
    rpc_oid := to_regprocedure(rpc_name);
    if rpc_oid is null then raise exception 'FAIL: missing Intake Notes RPC %', rpc_name; end if;
    select procedure.proconfig, procedure.prosecdef into config, is_definer
      from pg_proc procedure where procedure.oid=rpc_oid;
    if not is_definer or not ('search_path=""'=any(coalesce(config,array[]::text[]))) then
      raise exception 'FAIL: unsafe RPC security configuration for %',rpc_name;
    end if;
    if not has_function_privilege('authenticated',rpc_oid,'EXECUTE')
      or has_function_privilege('anon',rpc_oid,'EXECUTE')
      or has_function_privilege('service_role',rpc_oid,'EXECUTE') then
      raise exception 'FAIL: unexpected RPC execution grants for %',rpc_name;
    end if;
  end loop;

  if not has_function_privilege('service_role','public.delete_disposable_intake_graph(uuid)','EXECUTE') or has_function_privilege('authenticated','public.delete_disposable_intake_graph(uuid)','EXECUTE') then
    raise exception 'FAIL: existing disposable Intake deletion RPC grants changed';
  end if;
  if has_table_privilege('authenticated','public.intake_notes','SELECT') or has_table_privilege('authenticated','public.intake_notes','INSERT') or has_table_privilege('authenticated','public.intake_notes','UPDATE') or has_table_privilege('authenticated','public.intake_notes','DELETE')
    or has_table_privilege('authenticated','public.intake_note_revisions','SELECT') or has_table_privilege('authenticated','public.intake_note_revisions','INSERT') or has_table_privilege('authenticated','public.intake_note_revisions','UPDATE') or has_table_privilege('authenticated','public.intake_note_revisions','DELETE')
    or has_table_privilege('anon','public.intake_notes','SELECT') then
    raise exception 'FAIL: direct note table access is granted';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.intake_notes'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.intake_note_revisions'::regclass) then
    raise exception 'FAIL: note tables must retain RLS';
  end if;
  if position('private.current_user_can_manage_intake(target_request_id)' in lower(pg_get_functiondef(to_regprocedure('private.current_user_can_access_intake_notes(uuid)'))))=0
    or position('private.current_user_is_active()' in lower(pg_get_functiondef(to_regprocedure('private.current_user_can_access_intake_notes(uuid)'))))=0 then
    raise exception 'FAIL: notes do not use canonical active Intake authorization';
  end if;
  source := lower(pg_get_functiondef(to_regprocedure('public.create_intake_note(uuid,text,uuid)')));
  if position('public.assert_view_as_writes_allowed()' in source)=0
    or position('auth.uid()' in source)=0
    or position('submission_id' in source)=0
    or position('insert into public.intake_note_revisions' in source)=0 then
    raise exception 'FAIL: create authorship, View As, idempotency, or revision contract is missing';
  end if;
  source := lower(pg_get_functiondef(to_regprocedure('public.update_intake_note(uuid,text,timestamptz)')));
  if position('public.assert_view_as_writes_allowed()' in source)=0
    or position('for update' in source)=0
    or position('target_expected_updated_at is distinct from v_note.updated_at' in source)=0
    or position('v_note.author_profile_id <> v_actor' in source)=0 then
    raise exception 'FAIL: edit ownership, stale-write, locking, or View As guard is missing';
  end if;
  source := lower(pg_get_functiondef(to_regprocedure('public.delete_intake_note(uuid)')));
  if position('public.assert_view_as_writes_allowed()' in source)=0
    or position('v_note.author_profile_id <> v_actor and v_actor_role not in' in source)=0
    or position('set deleted_at' in source)=0
    or position('insert into public.intake_note_revisions' in source)=0 then
    raise exception 'FAIL: soft-delete ownership, revision, or View As guard is missing';
  end if;
  source := lower(pg_get_functiondef(to_regprocedure('public.get_intake_notes(uuid,timestamptz,uuid,integer)')));
  if position('(note.created_at, note.id) < (target_before_created_at, target_before_note_id)' in source)=0
    or position('limit v_page_size + 1' in source)=0
    or position('greatest(1, least(coalesce(target_page_size, 10), 10))' in source)=0 then
    raise exception 'FAIL: stable bounded note pagination is missing';
  end if;
  source := lower(pg_get_functiondef(to_regprocedure('private.notify_intake_note_change()')));
  if position('private.send_people_realtime_signal(''people:admin'', ''people_teams_invalidated'')' in source)=0
    or position('people:campus:' in source)=0
    or position('body' in source)>0 then
    raise exception 'FAIL: note Realtime routing is not scoped or payload-minimal';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.intake_notes'::regclass and tgname='intake_notes_private_realtime_invalidation' and not tgisinternal) then
    raise exception 'FAIL: Intake note Realtime trigger is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='realtime' and tablename='messages' and policyname='people_teams_realtime_admin_read' and qual ilike '%current_user_has_role%')
    or not exists(select 1 from pg_policies where schemaname='realtime' and tablename='messages' and policyname='people_teams_realtime_campus_read' and qual ilike '%current_user_oversees_campus%')
    or not exists(select 1 from pg_policies where schemaname='realtime' and tablename='messages' and policyname='people_teams_realtime_scope_guard' and permissive='RESTRICTIVE') then
    raise exception 'FAIL: existing private Realtime role/campus authorization policies are missing';
  end if;
  if (select confdeltype from pg_constraint where conrelid='public.intake_notes'::regclass and conname='intake_notes_intake_request_id_fkey') <> 'c'
    or (select confdeltype from pg_constraint where conrelid='public.intake_note_revisions'::regclass and conname='intake_note_revisions_intake_request_id_fkey') <> 'c' then
    raise exception 'FAIL: Intake deletion lifecycle does not cascade note content and revisions';
  end if;
end;
$$;

-- Select existing DEV role identities and campuses. No Auth API calls are made.
create temporary table runtime_note_actors on commit drop as
with active_roles as (
  select profile.id, roles.role,
    (select assignment.campus_id from public.campus_lead_assignments assignment
      join public.campuses campus on campus.id=assignment.campus_id and campus.active
      where assignment.profile_id=profile.id and assignment.ended_at is null
      order by assignment.started_at,assignment.campus_id limit 1) as campus_id
  from public.profiles profile join public.profile_roles roles on roles.profile_id=profile.id
  where profile.status='active'
), selected as (
  select
    (select id from active_roles where role='admin' order by id limit 1) admin_id,
    (select id from active_roles where role='super_admin' order by id limit 1) super_admin_id,
    (select profile.id from active_roles profile where profile.role='super_admin' and profile.id<>(select id from active_roles where role='super_admin' order by id limit 1) and not exists(select 1 from private.super_admin_view_sessions session where session.actor_profile_id=profile.id and session.status='active' and session.expires_at>now()) order by profile.id limit 1) view_as_super_admin_id,
    (select id from active_roles where role='campus_lead' and campus_id is not null order by id limit 1) campus_lead_id,
    (select campus_id from active_roles where role='campus_lead' and campus_id is not null order by id limit 1) lead_campus_id,
    (select id from active_roles where role='campus_lead' and campus_id=(select campus_id from active_roles where role='campus_lead' and campus_id is not null order by id limit 1) and id<>(select id from active_roles where role='campus_lead' and campus_id is not null order by id limit 1) order by id limit 1) other_lead_id,
    (select id from active_roles where role='coach' order by id limit 1) coach_id,
    (select id from active_roles where role='counselor' order by id limit 1) counselor_id,
    (select id from active_roles where role='couple' order by id limit 1) couple_id,
    (select campus.id from public.campuses campus where campus.active and campus.id<>(select campus_id from active_roles where role='campus_lead' and campus_id is not null order by id limit 1) order by campus.name limit 1) cross_campus_id
)
select * from selected;

do $$
begin
  if not exists(select 1 from runtime_note_actors where admin_id is not null and super_admin_id is not null and view_as_super_admin_id is not null and campus_lead_id is not null and other_lead_id is not null and lead_campus_id is not null and coach_id is not null and counselor_id is not null and couple_id is not null and cross_campus_id is not null) then
    raise exception 'FAIL: DEV lacks active identities/campuses for the full role and scope contract';
  end if;
end;
$$;

create temporary table runtime_note_requests(request_key text primary key,request_id uuid not null unique,campus_id uuid not null) on commit drop;
insert into runtime_note_requests values
  ('same_campus',gen_random_uuid(),(select lead_campus_id from runtime_note_actors)),
  ('cross_campus',gen_random_uuid(),(select cross_campus_id from runtime_note_actors)),
  ('delete_fixture',gen_random_uuid(),(select lead_campus_id from runtime_note_actors)),
  ('blocked_fixture',gen_random_uuid(),(select lead_campus_id from runtime_note_actors)),
  ('rollback_fixture',gen_random_uuid(),(select lead_campus_id from runtime_note_actors));
insert into public.intake_requests(id,status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,referral_source_other)
select request_id,'under_review','married',campus_id,false,array['lay_counselor'],'Rollback-only Internal Notes authorization contract.','other','Temporary verifier fixture.' from runtime_note_requests;
create temporary table runtime_note_results(assertion text primary key,passed boolean not null) on commit drop;
create temporary table runtime_note_ids(note_key text primary key,note_id uuid not null) on commit drop;
create temporary table runtime_note_delete_realtime_baseline on commit drop as
select topics.topic,count(message.*)::bigint as messages
from (values
  ('people:admin'::text),
  ('people:campus:'||(select lead_campus_id::text from runtime_note_actors)),
  ('people:campus:'||(select cross_campus_id::text from runtime_note_actors))
) topics(topic)
left join realtime.messages message
  on message.topic=topics.topic and message.event='in_app_notification_changed'
group by topics.topic;
create temporary table runtime_note_realtime_baseline on commit drop as
select topics.topic,count(message.*)::bigint as messages from (values ('people:admin'::text),('people:campus:'||(select lead_campus_id::text from runtime_note_actors)),('people:campus:'||(select cross_campus_id::text from runtime_note_actors))) topics(topic)
left join realtime.messages message on message.topic=topics.topic and message.event='people_teams_invalidated' group by topics.topic;
create temporary table runtime_note_side_effect_baseline on commit drop as
select request.request_id,
  (select count(*) from public.in_app_notifications notification where notification.intake_request_id=request.request_id) as notifications,
  (select count(*) from public.notification_deliveries delivery where delivery.related_entity_type='intake_request' and delivery.related_entity_id=request.request_id) as deliveries
from runtime_note_requests request where request.request_key<>'delete_fixture';
create temporary table runtime_note_deletion_baseline on commit drop as
select request.request_key,request.request_id,
  (select count(*) from public.in_app_notifications notification where notification.intake_request_id=request.request_id) as notifications,
  (select count(*) from public.intake_request_status_history history where history.intake_request_id=request.request_id) as status_history
from runtime_note_requests request
where request.request_key in ('blocked_fixture','rollback_fixture');
do $$
declare fixture_intake_id uuid; generated_group_id uuid:=gen_random_uuid(); actor_id uuid;
begin
  select request.request_id into fixture_intake_id from runtime_note_requests request where request_key='blocked_fixture';
  select actors.admin_id into actor_id from runtime_note_actors actors;
  insert into public.groups(id,campus_id,group_type,name)
  values(generated_group_id,(select request.campus_id from runtime_note_requests request where request.request_id=fixture_intake_id),'couple','Rollback-only blocked deletion Couple');
  update public.intake_requests set invited_group_id=generated_group_id where id=fixture_intake_id;
  insert into public.counseling_cases(campus_id,couple_group_id,status,created_by)
  values((select request.campus_id from runtime_note_requests request where request.request_id=fixture_intake_id),generated_group_id,'requested',actor_id);
end $$;
create function pg_temp.fail_selected_intake_history_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.intake_request_id::text = current_setting('runtime.intake_delete_failure_id', true) then
    raise exception 'runtime injected Intake deletion failure';
  end if;
  return old;
end;
$$;
create trigger runtime_fail_selected_intake_history_delete
before delete on public.intake_request_status_history
for each row execute function pg_temp.fail_selected_intake_history_delete();
grant select on runtime_note_actors,runtime_note_requests,runtime_note_ids to authenticated,anon;
grant select on runtime_note_requests to service_role;
grant select on runtime_note_deletion_baseline to service_role;
grant select,insert on runtime_note_results to authenticated,anon;
grant insert on runtime_note_results to service_role;
grant insert on runtime_note_ids to authenticated;

-- Create and page notes through the real public RPC under an authenticated Campus Lead.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',(select campus_lead_id::text from runtime_note_actors),true);
do $$
declare request_id uuid; result jsonb; note_id uuid; submission_id uuid:=gen_random_uuid(); page_one jsonb; page_two jsonb; i integer;
begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  result := public.create_intake_note(request_id,'First staff note.',submission_id);
  note_id := (result->>'note_id')::uuid;
  if result->>'created'<>'true' then raise exception 'FAIL: authorized same-campus Campus Lead could not create a note'; end if;
  insert into runtime_note_results values('Campus Lead same-campus note create with server-derived authorship',true);
  result := public.create_intake_note(request_id,'First staff note.',submission_id);
  if result->>'created'<>'false' or (result->>'note_id')::uuid<>note_id then raise exception 'FAIL: note retry was not idempotent'; end if;
  insert into runtime_note_results values('duplicate submission ID is idempotent',true);
  if not exists(select 1 from jsonb_array_elements(public.get_intake_notes(request_id,null,null,10)->'notes') item where item->>'id'=note_id::text and item->>'author_profile_id'=auth.uid()::text and item->>'author_name'=(select concat_ws(' ',profile.first_name,profile.last_name) from public.profiles profile where profile.id=auth.uid()) and item->>'author_role'='campus_lead' and (item->>'created_at')::timestamptz between now()-interval '5 minutes' and clock_timestamp()) then raise exception 'FAIL: note author identity, role, or timestamp was caller controlled'; end if;
  insert into runtime_note_results values('authorship, role, timestamp derived from active actor',true);

  for i in 2..11 loop
    perform public.create_intake_note(request_id,'Pagination note '||i,gen_random_uuid());
  end loop;
  page_one := public.get_intake_notes(request_id,null,null,10);
  if jsonb_array_length(page_one->'notes')<>10 or page_one->>'has_more'<>'true' then raise exception 'FAIL: first note page is not ten rows with a continuation'; end if;
  note_id := (page_one->'notes'->0->>'id')::uuid;
  insert into runtime_note_ids values('owner_note',note_id),('admin_delete_note',(page_one->'notes'->1->>'id')::uuid);
  page_two := public.get_intake_notes(request_id,(page_one->'notes'->9->>'created_at')::timestamptz,(page_one->'notes'->9->>'id')::uuid,10);
  if jsonb_array_length(page_two->'notes')<>1 or (page_one->'notes'->9->>'id')=(page_two->'notes'->0->>'id') then raise exception 'FAIL: stable note cursor duplicated or skipped the final row'; end if;
  insert into runtime_note_results values('bounded stable pagination returns ten then one distinct note',true);
end;
$$;

-- Another same-campus Campus Lead can read, but cannot edit/delete a colleague's note.
select set_config('request.jwt.claim.sub',(select other_lead_id::text from runtime_note_actors),true);
do $$
declare request_id uuid; note_id uuid; changed_at timestamptz; failure text; page jsonb;
begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  note_id := (select ids.note_id from runtime_note_ids ids where ids.note_key='owner_note');
  page := public.get_intake_notes(request_id,null,null,10);
  select (item->>'updated_at')::timestamptz into changed_at from jsonb_array_elements(page->'notes') item where item->>'id'=note_id::text;
  begin perform public.update_intake_note(note_id,'forged edit',changed_at); raise exception 'FAIL: nonauthor edit unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Only the original author%' then raise exception 'FAIL: unexpected edit denial: %',failure; end if; end;
  begin perform public.delete_intake_note(note_id); raise exception 'FAIL: Campus Lead deleted another author note'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Only the note author%' then raise exception 'FAIL: unexpected delete denial: %',failure; end if; end;
  insert into runtime_note_results values('same-campus read and nonauthor edit/delete denial',true);
end;
$$;

-- Cross-campus access and nonstaff roles are denied through public RPCs.
select set_config('request.jwt.claim.sub',(select campus_lead_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='cross_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: cross-campus note read unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected cross-campus read denial: %',failure; end if; end;
  insert into runtime_note_results values('Campus Lead cross-campus read denial',true);
  begin perform public.create_intake_note(request_id,'forged campus note',gen_random_uuid()); raise exception 'FAIL: cross-campus note create unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected cross-campus create denial: %',failure; end if; end;
  insert into runtime_note_results values('Campus Lead cross-campus create denial',true);
end $$;

select set_config('request.jwt.claim.sub',(select coach_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: Coach note read unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Coach denial: %',failure; end if; end;
  insert into runtime_note_results values('Coach denied from Intake notes',true);
end $$;
select set_config('request.jwt.claim.sub',(select counselor_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: Counselor note read unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Counselor denial: %',failure; end if; end;
  insert into runtime_note_results values('Counselor denied from Intake notes',true);
end $$;
select set_config('request.jwt.claim.sub',(select couple_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: Couple note read unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Couple denial: %',failure; end if; end;
  insert into runtime_note_results values('Couple denied from Intake notes',true);
end $$;

-- Owner edit and soft-delete append immutable revisions; staff Admins may delete others.
select set_config('request.jwt.claim.sub',(select campus_lead_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; note_id uuid; changed_at timestamptz; failure text; page jsonb; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  note_id := (select ids.note_id from runtime_note_ids ids where ids.note_key='owner_note');
  page := public.get_intake_notes(request_id,null,null,10);
  select (item->>'updated_at')::timestamptz into changed_at from jsonb_array_elements(page->'notes') item where item->>'id'=note_id::text;
  perform public.update_intake_note(note_id,'Edited by original author.',changed_at);
  begin perform public.update_intake_note(note_id,'Stale edit.',changed_at); raise exception 'FAIL: stale note edit unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%changed after you opened it%' then raise exception 'FAIL: unexpected stale-edit response: %',failure; end if; end;
  perform public.delete_intake_note(note_id);
  insert into runtime_note_results values('author edit, stale-write denial, and soft-delete flow',true);
end $$;
select set_config('request.jwt.claim.sub',(select admin_id::text from runtime_note_actors),true);
do $$ declare note_id uuid; request_id uuid; page jsonb; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  perform public.correct_intake_request_review_status(request_id,'ready_for_review');
  perform public.correct_intake_request_review_status(request_id,'under_review');
  page := public.get_intake_notes(request_id,null,null,10);
  if page->>'note_count'<>'10' then raise exception 'FAIL: Intake notes did not survive Intake status correction and reopening'; end if;
  insert into runtime_note_results values('notes preserved through status correction and reopening',true);
  select request.request_id into request_id from runtime_note_requests request where request_key='cross_campus';
  perform public.get_intake_notes(request_id,null,null,10);
  perform public.create_intake_note(request_id,'Organization-wide Admin note.',gen_random_uuid());
  insert into runtime_note_results values('Admin organization-wide read and create access',true);
  note_id := (select ids.note_id from runtime_note_ids ids where ids.note_key='admin_delete_note');
  perform public.delete_intake_note(note_id);
  insert into runtime_note_results values('Admin may delete another staff author note',true);
end $$;
select set_config('request.jwt.claim.sub',(select super_admin_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; page jsonb; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='cross_campus';
  page := public.get_intake_notes(request_id,null,null,10);
  if page->>'note_count'<>'1' then raise exception 'FAIL: Super Admin did not read the organization-wide Admin note'; end if;
  perform public.create_intake_note(request_id,'Organization-wide Super Admin note.',gen_random_uuid());
  insert into runtime_note_results values('Super Admin organization-wide read and create access',true);
end $$;

-- View As is denied at the database RPC boundary; anon cannot execute the RPCs.
reset role;
insert into private.super_admin_view_sessions(actor_profile_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at)
select view_as_super_admin_id,campus_lead_id,'campus_lead','active',now(),now(),now()+interval '10 minutes',now()+interval '60 minutes' from runtime_note_actors;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',(select view_as_super_admin_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.create_intake_note(request_id,'View As should be read only.',gen_random_uuid()); raise exception 'FAIL: View As note creation unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if position('Application changes are disabled while viewing as another user.' in failure)=0 then raise exception 'FAIL: unexpected View As denial: %',failure; end if; end;
  insert into runtime_note_results values('database View As mutation denial',true);
end $$;

reset role;
update public.profiles set status='deactivated',deactivated_at=now() where id=(select campus_lead_id from runtime_note_actors);
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',(select campus_lead_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: inactive Campus Lead note read unexpectedly succeeded'; exception when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected inactive Campus Lead denial: %',failure; end if; end;
  insert into runtime_note_results values('inactive Campus Lead denied from Intake notes',true);
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claim.role','anon',true);
do $$ declare request_id uuid; failure text; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='same_campus';
  begin perform public.get_intake_notes(request_id,null,null,10); raise exception 'FAIL: anonymous note read unexpectedly succeeded'; exception when insufficient_privilege then null; when others then get stacked diagnostics failure=message_text; if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected anonymous denial: %',failure; end if; end;
  insert into runtime_note_results values('anonymous note read denied',true);
end $$;
reset role;

-- Exercise the existing service-role Intake deletion path with a temporary note and revision.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',(select admin_id::text from runtime_note_actors),true);
do $$ declare request_id uuid; created jsonb; note_id uuid; page jsonb; changed_at timestamptz; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='delete_fixture';
  created := public.create_intake_note(request_id,'Temporary deletion lifecycle note.',gen_random_uuid());
  note_id := (created->>'note_id')::uuid;
  page := public.get_intake_notes(request_id,null,null,10);
  select (item->>'updated_at')::timestamptz into changed_at from jsonb_array_elements(page->'notes') item where item->>'id'=note_id::text;
  perform public.update_intake_note(note_id,'Revised deletion lifecycle note.',changed_at);
  insert into runtime_note_ids values('delete_fixture',note_id);
end $$;
reset role;

-- Exercise read and unread notification removal while retaining a notification
-- tied to a different Intake as the unrelated-record sentinel.
update public.in_app_notifications notification
set read_at=clock_timestamp()
where notification.id=(
  select candidate.id
  from public.in_app_notifications candidate
  where candidate.intake_request_id=(select request.request_id from runtime_note_requests request where request_key='delete_fixture')
  order by candidate.recipient_profile_id
  limit 1
);
do $$
declare target_request_id uuid; unrelated_request_id uuid;
begin
  select request.request_id into target_request_id from runtime_note_requests request where request_key='delete_fixture';
  select request.request_id into unrelated_request_id from runtime_note_requests request where request_key='same_campus';
  if (select count(*) from public.in_app_notifications notification where notification.intake_request_id=target_request_id and notification.read_at is not null)=0
    or (select count(*) from public.in_app_notifications notification where notification.intake_request_id=target_request_id and notification.read_at is null)=0 then
    raise exception 'FAIL: deletion fixture must contain both read and unread notification rows';
  end if;
  if not exists(select 1 from public.in_app_notifications notification where notification.intake_request_id=unrelated_request_id) then
    raise exception 'FAIL: unrelated notification preservation fixture is missing';
  end if;
  insert into runtime_note_results values('deletion fixture covers read and unread notifications plus an unrelated notification',true);
end $$;

-- Non-service roles cannot invoke the privileged deletion RPC.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',(select coach_id::text from runtime_note_actors),true);
do $$
declare request_id uuid; failure text;
begin
  select request.request_id into request_id from runtime_note_requests request where request_key='blocked_fixture';
  begin
    perform public.delete_disposable_intake_graph(request_id);
    raise exception 'FAIL: unauthorized deletion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  when others then
    get stacked diagnostics failure=message_text;
    if failure not like '%permission denied%' then raise exception 'FAIL: unexpected unauthorized deletion error: %',failure; end if;
  end;
  insert into runtime_note_results values('unauthorized direct deletion denied with Intake notifications intact',true);
end $$;
reset role;
do $$
declare fixture_intake_id uuid;
begin
  select request.request_id into fixture_intake_id from runtime_note_requests request where request_key='blocked_fixture';
  if not exists(select 1 from public.intake_requests request where request.id=fixture_intake_id)
    or not exists(select 1 from public.in_app_notifications notification where notification.intake_request_id=fixture_intake_id) then
    raise exception 'FAIL: unauthorized deletion changed Intake or notification records';
  end if;
end $$;

-- The RPC deletes first in its transaction and then hits this case-history
-- guard. Catching the exception lets the contract verify rows rolled back.
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$
declare request_id uuid; failure text;
begin
  select request.request_id into request_id from runtime_note_requests request where request_key='blocked_fixture';
  begin
    perform public.delete_disposable_intake_graph(request_id);
    raise exception 'FAIL: ineligible Couple deletion unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure=message_text;
    if failure not like '%intake_delete_blocker:counseling_case_history%' then raise exception 'FAIL: unexpected ineligible deletion error: %',failure; end if;
  end;
  insert into runtime_note_results values('ineligible deletion rolls back notification removal and preserves linked records',true);
end $$;
reset role;
do $$
declare fixture_intake_id uuid;
begin
  select baseline.request_id into fixture_intake_id
  from runtime_note_deletion_baseline baseline where baseline.request_key='blocked_fixture';
  if (select count(*) from public.in_app_notifications notification where notification.intake_request_id=fixture_intake_id)
      <> (select baseline.notifications from runtime_note_deletion_baseline baseline where baseline.request_key='blocked_fixture')
    or not exists(select 1 from public.intake_requests request where request.id=fixture_intake_id)
    or not exists(select 1 from public.groups team where team.id=(select request.invited_group_id from public.intake_requests request where request.id=fixture_intake_id))
    or not exists(select 1 from public.counseling_cases counseling_case where counseling_case.couple_group_id=(select request.invited_group_id from public.intake_requests request where request.id=fixture_intake_id)) then
    raise exception 'FAIL: ineligible deletion changed linked Intake, Couple, Case, or notification records';
  end if;
end $$;

-- Inject a later deletion failure after notification removal and Realtime send.
-- The function call is a subtransaction here, so both row and message changes
-- must roll back while the outer contract can assert their original state.
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('runtime.intake_delete_failure_id',(select request.request_id::text from runtime_note_requests request where request_key='rollback_fixture'),true);
do $$
declare request_id uuid; failure text;
begin
  select request.request_id into request_id from runtime_note_requests request where request_key='rollback_fixture';
  begin
    perform public.delete_disposable_intake_graph(request_id);
    raise exception 'FAIL: injected Intake deletion failure unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure=message_text;
    if failure not like '%runtime injected Intake deletion failure%' then raise exception 'FAIL: unexpected injected deletion error: %',failure; end if;
  end;
  insert into runtime_note_results values('failure after notification cleanup rolls back notification deletion and Realtime messages',true);
end $$;
reset role;
do $$
declare fixture_intake_id uuid;
begin
  select baseline.request_id into fixture_intake_id
  from runtime_note_deletion_baseline baseline where baseline.request_key='rollback_fixture';
  if (select count(*) from public.in_app_notifications notification where notification.intake_request_id=fixture_intake_id)
      <> (select baseline.notifications from runtime_note_deletion_baseline baseline where baseline.request_key='rollback_fixture')
    or (select count(*) from public.intake_request_status_history history where history.intake_request_id=fixture_intake_id)
      <> (select baseline.status_history from runtime_note_deletion_baseline baseline where baseline.request_key='rollback_fixture')
    or not exists(select 1 from public.intake_requests request where request.id=fixture_intake_id)
    or (select count(*) from realtime.messages message where message.topic='people:admin' and message.event='in_app_notification_changed')
      <> (select baseline_row.messages from runtime_note_delete_realtime_baseline baseline_row where baseline_row.topic='people:admin')
    or (select count(*) from realtime.messages message where message.topic='people:campus:'||(select actors.lead_campus_id::text from runtime_note_actors actors) and message.event='in_app_notification_changed')
      <> (select baseline_row.messages from runtime_note_delete_realtime_baseline baseline_row where baseline_row.topic='people:campus:'||(select actors.lead_campus_id::text from runtime_note_actors actors)) then
    raise exception 'FAIL: failed final deletion did not restore notification, history, and Realtime records';
  end if;
end $$;

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ declare request_id uuid; response jsonb; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='delete_fixture';
  response := public.delete_disposable_intake_graph(request_id);
  if response is null then raise exception 'FAIL: Intake deletion RPC returned no result'; end if;
end $$;
reset role;
do $$ declare target_topic text; baseline bigint; current_count bigint; begin
  select baseline_row.topic,baseline_row.messages into target_topic,baseline
  from runtime_note_delete_realtime_baseline baseline_row where baseline_row.topic='people:admin';
  select count(*) into current_count from realtime.messages message where message.topic=target_topic and message.event='in_app_notification_changed';
  if current_count<=baseline then raise exception 'FAIL: successful Intake deletion did not invalidate Admin unread counts'; end if;
  select baseline_row.topic,baseline_row.messages into target_topic,baseline
  from runtime_note_delete_realtime_baseline baseline_row where baseline_row.topic='people:campus:'||(select lead_campus_id::text from runtime_note_actors);
  select count(*) into current_count from realtime.messages message where message.topic=target_topic and message.event='in_app_notification_changed';
  if current_count<=baseline then raise exception 'FAIL: successful Intake deletion did not invalidate affected Campus Lead unread counts'; end if;
  select baseline_row.topic,baseline_row.messages into target_topic,baseline
  from runtime_note_delete_realtime_baseline baseline_row where baseline_row.topic='people:campus:'||(select cross_campus_id::text from runtime_note_actors);
  select count(*) into current_count from realtime.messages message where message.topic=target_topic and message.event='in_app_notification_changed';
  if current_count<>baseline then raise exception 'FAIL: Intake deletion invalidated an unrelated campus topic'; end if;
  if exists(
    select 1 from realtime.messages message
    where message.event='in_app_notification_changed'
      and message.topic in ('people:admin','people:campus:'||(select lead_campus_id::text from runtime_note_actors))
      and (message.payload-'changed'-'id'<>'{}'::jsonb or message.payload->>'changed'<>'true' or message.private is not true)
  ) then raise exception 'FAIL: notification deletion Realtime signal exposes payload or is not private'; end if;
  insert into runtime_note_results values('successful deletion routes invalidations only to Admin and affected campus scopes',true);
end $$;
do $$ declare request_id uuid; target_note_id uuid; begin
  select request.request_id into request_id from runtime_note_requests request where request_key='delete_fixture';
  target_note_id := (select ids.note_id from runtime_note_ids ids where ids.note_key='delete_fixture');
  if exists(select 1 from public.intake_requests request where request.id=request_id)
    or exists(select 1 from public.intake_notes note where note.id=target_note_id)
    or exists(select 1 from public.intake_note_revisions revision where revision.note_id=target_note_id)
    or exists(select 1 from public.in_app_notifications notification where notification.intake_request_id=request_id) then
    raise exception 'FAIL: Intake deletion left notification, note, or revision rows behind';
  end if;
  if not exists(select 1 from public.in_app_notifications notification where notification.intake_request_id=(select request.request_id from runtime_note_requests request where request_key='same_campus')) then
    raise exception 'FAIL: deleting one Intake changed an unrelated notification';
  end if;
  insert into runtime_note_results values('eligible deletion removes linked notifications, notes, and revisions while preserving unrelated notification',true);
end $$;

do $$ declare assertions integer; begin
  if (select count(*) from public.audit_events event where event.entity_type='intake_note' and event.details->>'intake_request_id' in (select request_id::text from runtime_note_requests))<>18 then
    raise exception 'FAIL: note audit events do not match successful create/edit/delete operations';
  end if;
  if (select count(*) from public.intake_note_revisions revision where revision.note_id=(select ids.note_id from runtime_note_ids ids where ids.note_key='owner_note') and revision.action in ('created','edited','deleted'))<>3 then
    raise exception 'FAIL: author create/edit/delete revisions were not retained append-only';
  end if;
  if not exists(select 1 from runtime_note_realtime_baseline baseline join (select message.topic,count(*)::bigint as messages from realtime.messages message where message.event='people_teams_invalidated' group by message.topic) current_messages using(topic) where current_messages.messages>baseline.messages and baseline.topic='people:admin')
    or not exists(select 1 from runtime_note_realtime_baseline baseline join (select message.topic,count(*)::bigint as messages from realtime.messages message where message.event='people_teams_invalidated' group by message.topic) current_messages using(topic) where current_messages.messages>baseline.messages and baseline.topic='people:campus:'||(select lead_campus_id::text from runtime_note_actors))
    or not exists(select 1 from runtime_note_realtime_baseline baseline join (select message.topic,count(*)::bigint as messages from realtime.messages message where message.event='people_teams_invalidated' group by message.topic) current_messages using(topic) where current_messages.messages>baseline.messages and baseline.topic='people:campus:'||(select cross_campus_id::text from runtime_note_actors)) then
    raise exception 'FAIL: expected minimal Admin and current-campus note Realtime invalidations';
  end if;
  if exists(select 1 from realtime.messages message join runtime_note_realtime_baseline baseline on baseline.topic=message.topic where message.event='people_teams_invalidated' and (message.payload-'changed'-'id'<>'{}'::jsonb or message.payload->>'changed'<>'true' or message.private is not true)) then
    raise exception 'FAIL: note Realtime invalidation includes sensitive payload';
  end if;
  if exists(select 1 from runtime_note_side_effect_baseline baseline where baseline.notifications<>(select count(*) from public.in_app_notifications notification where notification.intake_request_id=baseline.request_id) or baseline.deliveries<>(select count(*) from public.notification_deliveries delivery where delivery.related_entity_type='intake_request' and delivery.related_entity_id=baseline.request_id)) then
    raise exception 'FAIL: note or Intake status operations changed notification or email delivery rows';
  end if;
  insert into runtime_note_results values('audit, minimal Realtime, and no email/bell notification side effects',true);
  select count(*) into assertions from runtime_note_results where passed;
  if assertions<>25 then raise exception 'FAIL: expected 25 runtime note assertions, got %',assertions; end if;
  raise notice 'PASS: % Intake Internal Notes runtime assertions; rollback required',assertions;
end $$;

select count(*) filter (where passed)::integer as passed_assertions,
  count(*)::integer as total_assertions
from runtime_note_results;

rollback;
