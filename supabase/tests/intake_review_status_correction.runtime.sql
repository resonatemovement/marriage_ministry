-- Rollback-only authenticated runtime contract for Intake review-status correction.
-- Apply this file only inside an explicit transaction followed by ROLLBACK.
begin;

do $$
declare
  correction_oid regprocedure := to_regprocedure('public.correct_intake_request_review_status(uuid,public.intake_request_status)');
  source text;
  config text[];
  security_definer boolean;
begin
  if correction_oid is null then raise exception 'FAIL: correction RPC is not installed'; end if;
  select pg_get_functiondef(correction_oid), procedure.proconfig, procedure.prosecdef into source, config, security_definer
    from pg_proc procedure where procedure.oid=correction_oid;
  if not security_definer or not ('search_path=""'=any(coalesce(config,array[]::text[]))) then raise exception 'FAIL: correction RPC security configuration is incorrect'; end if;
  if not has_function_privilege('authenticated',correction_oid,'EXECUTE') or has_function_privilege('anon',correction_oid,'EXECUTE') then raise exception 'FAIL: RPC execution grants are incorrect'; end if;
  if position('private.current_user_can_manage_intake(target_request_id)' in lower(source))=0
    or position('public.assert_view_as_writes_allowed()' in lower(source))=0
    or position('for update' in lower(source))=0
    or position('current_request.invited_group_id is not null' in lower(source))=0
    or position('from public.invitations' in lower(source))=0
    or position('from public.counseling_cases' in lower(source))=0
    or position('group_type = ''couple''' in lower(source))=0
    or position('insert into public.intake_request_status_history' in lower(source))=0
    or position('insert into public.audit_events' in lower(source))=0
    or position('in_app_notifications' in lower(source))>0
    or position('invite_intake_request' in lower(source))>0 then
    raise exception 'FAIL: authorization, View As, transition safeguards, history/audit, or no-notification contract changed';
  end if;
end;
$$;

-- Capture real active DEV identities and campus scopes without exposing personal data.
create temporary table runtime_actors on commit drop as
with actor_rows as (
  select p.id, r.role, p.status,
         (select cla.campus_id from public.campus_lead_assignments cla
           join public.campuses campus on campus.id = cla.campus_id and campus.active
          where cla.profile_id = p.id and cla.ended_at is null
          order by cla.started_at, cla.campus_id limit 1) as lead_campus_id
    from public.profiles p
    join public.profile_roles r on r.profile_id = p.id
   where p.status = 'active'
     and r.role in ('admin','super_admin','campus_lead','coach','counselor','couple')
),
selected as (
  select
    (select id from actor_rows where role='admin' order by id limit 1) as admin_id,
    (select id from actor_rows where role='super_admin'
      and not exists (select 1 from private.super_admin_view_sessions s where s.actor_profile_id=actor_rows.id and s.status='active' and s.expires_at>now())
      order by id limit 1) as super_admin_id,
    (select id from actor_rows where role='super_admin'
      and not exists (select 1 from private.super_admin_view_sessions s where s.actor_profile_id=actor_rows.id and s.status='active' and s.expires_at>now())
      and id <> (select id from actor_rows where role='super_admin' and not exists (select 1 from private.super_admin_view_sessions s where s.actor_profile_id=actor_rows.id and s.status='active' and s.expires_at>now()) order by id limit 1)
      order by id limit 1) as view_as_admin_id,
    (select id from actor_rows where role='campus_lead' and lead_campus_id is not null order by id limit 1) as campus_lead_id,
    (select lead_campus_id from actor_rows where role='campus_lead' and lead_campus_id is not null order by id limit 1) as campus_lead_campus_id,
    (select id from actor_rows where role='campus_lead' and lead_campus_id is not null
      and lead_campus_id = (select lead_campus_id from actor_rows where role='campus_lead' and lead_campus_id is not null order by id limit 1)
      and id <> (select id from actor_rows where role='campus_lead' and lead_campus_id is not null order by id limit 1)
      order by id limit 1) as inactive_lead_id,
    (select id from actor_rows where role='coach' order by id limit 1) as coach_id,
    (select id from actor_rows where role='counselor' order by id limit 1) as counselor_id,
    (select id from actor_rows where role='couple' order by id limit 1) as couple_id,
    (select id from public.campuses where active and id <> (select lead_campus_id from actor_rows where role='campus_lead' and lead_campus_id is not null order by id limit 1) order by name limit 1) as other_campus_id
)
select * from selected;

do $$
begin
  if not exists (select 1 from runtime_actors where admin_id is not null and super_admin_id is not null and view_as_admin_id is not null and campus_lead_id is not null and inactive_lead_id is not null and coach_id is not null and counselor_id is not null and couple_id is not null and campus_lead_campus_id is not null and other_campus_id is not null) then
    raise exception 'FAIL: DEV lacks required active role/campus fixtures for authenticated runtime verification';
  end if;
end;
$$;

insert into private.super_admin_view_sessions (actor_profile_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at)
select actors.view_as_admin_id,actors.campus_lead_id,'campus_lead','active',now(),now(),now()+interval '10 minutes',now()+interval '60 minutes' from runtime_actors actors;

create temporary table runtime_requests (
  request_key text primary key,
  request_id uuid not null unique,
  campus_id uuid,
  initial_status public.intake_request_status not null
) on commit drop;
insert into runtime_requests values
  ('lead_same',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('lead_cross',gen_random_uuid(),(select other_campus_id from runtime_actors),'under_review'),
  ('admin_org',gen_random_uuid(),(select other_campus_id from runtime_actors),'under_review'),
  ('super_admin_org',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'ready_for_review'),
  ('coach_denied',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('counselor_denied',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('couple_denied',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('inactive_denied',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('view_as_denied',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('invite_guard',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review'),
  ('case_guard',gen_random_uuid(),(select campus_lead_campus_id from runtime_actors),'under_review');

insert into public.intake_requests (id,status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,referral_source_other)
select request_id,initial_status,'married',campus_id,false,array['lay_counselor'],'Temporary transactional verifier fixture.','other','Rollback-only runtime test.'
from runtime_requests;
insert into public.intake_request_people (intake_request_id,person_position,first_name,last_name,email,phone,city)
select request_id,'requester'::public.intake_request_person_position,'Runtime','Requester',lower(request_id::text)||'-requester@example.invalid','0000000000','Verifier'
from runtime_requests where request_key <> 'case_guard'
union all
select request_id,'partner'::public.intake_request_person_position,'Runtime','Partner',lower(request_id::text)||'-partner@example.invalid','0000000000','Verifier'
from runtime_requests where request_key <> 'case_guard';

-- Use an existing uninvited Couple member with an active Case to exercise the
-- Case blocker without changing profiles, memberships, invitations, or Auth.
create temporary table runtime_case_profile on commit drop as
select profile.email
from public.profiles profile
join public.group_members member on member.profile_id=profile.id and member.ended_at is null
join public.groups couple_group on couple_group.id=member.group_id and couple_group.group_type='couple'
join public.counseling_cases counseling_case on counseling_case.couple_group_id=couple_group.id
where profile.email is not null
  and not exists(select 1 from public.invitations invitation where lower(btrim(invitation.email))=lower(btrim(profile.email)))
order by profile.id limit 1;
do $$ begin if not exists(select 1 from runtime_case_profile) then raise exception 'FAIL: no safe uninvited existing Couple Case identity was available for the runtime safeguard check'; end if; end $$;
insert into public.intake_request_people (intake_request_id,person_position,first_name,last_name,email,phone,city)
select request.request_id,'requester'::public.intake_request_person_position,'Runtime Guard','Requester',guard.email,'0000000000','Verifier'
from runtime_requests request cross join runtime_case_profile guard where request.request_key='case_guard';
insert into public.intake_request_people (intake_request_id,person_position,first_name,last_name,email,phone,city)
select request.request_id,'partner'::public.intake_request_person_position,'Runtime Guard','Partner','case-partner-'||request.request_id::text||'@example.invalid','0000000000','Verifier'
from runtime_requests request where request.request_key='case_guard';

-- Exercise the existing invitation blocker using a synthetic invitation only.
insert into public.invitations(email,first_name,last_name,intended_role,campus_id,invited_by)
select lower(request_id::text)||'-requester@example.invalid','Runtime','Requester','couple'::public.app_role,campus_id,(select admin_id from runtime_actors)
from runtime_requests where request_key='invite_guard';

-- Capture side-effect baselines after fixture creation and insert-trigger processing.
create temporary table runtime_baselines on commit drop as
select request.request_id,
       (select count(*) from public.in_app_notifications notification where notification.intake_request_id=request.request_id) as notification_count,
       (select count(*) from public.notification_deliveries delivery where delivery.related_entity_type='intake_request' and delivery.related_entity_id=request.request_id) as delivery_count,
       (select count(*) from public.intake_request_status_history history where history.intake_request_id=request.request_id) as history_count
from runtime_requests request;
create temporary table runtime_results (assertion text primary key, passed boolean not null) on commit drop;
create temporary table runtime_topic_baselines on commit drop as
select 'people:admin'::text as topic,count(*)::bigint as message_count from realtime.messages where topic='people:admin' and event='dashboard_invalidated'
union all select 'people:campus:' || campus_id::text,count(message.id)::bigint from (select campus_lead_campus_id as campus_id from runtime_actors union select other_campus_id from runtime_actors) campuses left join realtime.messages message on message.topic='people:campus:' || campus_id::text and message.event='dashboard_invalidated' group by campus_id;
grant select on runtime_actors, runtime_requests, runtime_baselines to authenticated, anon;
grant select,insert on runtime_results to authenticated, anon;
update public.profiles set status='deactivated',deactivated_at=now() where id=(select inactive_lead_id from runtime_actors);

-- These calls execute with the real Postgres authenticated role. auth.uid() reads
-- the same request.jwt.claim.sub value that Supabase sets from the signed session.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare
  actor uuid;
  request_id uuid;
  failure text;
begin
  select admin_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='admin_org';
  perform public.correct_intake_request_review_status(request_id,'ready_for_review');
  insert into runtime_results values ('active Admin organization-wide correction',true);

  select super_admin_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='super_admin_org';
  perform public.correct_intake_request_review_status(request_id,'under_review');
  insert into runtime_results values ('active Super Admin organization-wide correction',true);

  select campus_lead_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='lead_same';
  perform public.correct_intake_request_review_status(request_id,'ready_for_review');
  insert into runtime_results values ('active Campus Lead same-campus correction',true);

  select request.request_id into request_id from runtime_requests request where request.request_key='lead_cross';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: Campus Lead cross-campus correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Campus Lead cross-campus denial: %',failure; end if;
  end;
  insert into runtime_results values ('Campus Lead cross-campus denial',true);

  select coach_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='coach_denied';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: Coach correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Coach denial: %',failure; end if;
  end;
  insert into runtime_results values ('Coach role denial',true);

  select counselor_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='counselor_denied';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: Counselor correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Counselor denial: %',failure; end if;
  end;
  insert into runtime_results values ('Counselor role denial',true);

  select couple_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='couple_denied';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: Couple correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected Couple denial: %',failure; end if;
  end;
  insert into runtime_results values ('Couple role denial',true);

  select inactive_lead_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='inactive_denied';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: inactive Campus Lead correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Not authorized%' then raise exception 'FAIL: unexpected inactive-user denial: %',failure; end if;
  end;
  insert into runtime_results values ('inactive Campus Lead denial',true);

  select view_as_admin_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='view_as_denied';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: View As mutation unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%viewing as another user%' then raise exception 'FAIL: unexpected View As denial: %',failure; end if;
  end;
  insert into runtime_results values ('Super Admin View As mutation denial',true);

  select campus_lead_id into actor from runtime_actors;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  select request.request_id into request_id from runtime_requests request where request.request_key='invite_guard';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: invitation-linked correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%invitations exist%' then raise exception 'FAIL: unexpected invitation safeguard result: %',failure; end if;
  end;
  insert into runtime_results values ('invitation blocker',true);

  select request.request_id into request_id from runtime_requests request where request.request_key='case_guard';
  begin
    perform public.correct_intake_request_review_status(request_id,'ready_for_review');
    raise exception 'FAIL: Counseling Case correction unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Counseling Case exists%' then raise exception 'FAIL: unexpected Counseling Case safeguard result: %',failure; end if;
  end;
  insert into runtime_results values ('Counseling Case blocker',true);

  select request.request_id into request_id from runtime_requests request where request.request_key='lead_same';
  begin
    perform public.correct_intake_request_review_status(request_id,'closed');
    raise exception 'FAIL: invalid status transition unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    if failure not like '%Invalid Intake Request status correction%' then raise exception 'FAIL: unexpected transition denial: %',failure; end if;
  end;
  insert into runtime_results values ('invalid transition denial',true);
end;
$$;
reset role;

-- Anonymous is tested under its actual database role and must lack EXECUTE.
set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
do $$
declare request_id uuid; failure text;
begin
  select request.request_id into request_id from runtime_requests request where request.request_key='lead_same';
  begin
    perform public.correct_intake_request_review_status(request_id,'under_review');
    raise exception 'FAIL: anonymous correction unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  insert into runtime_results values ('anonymous RPC execution denial',true);
end;
$$;
reset role;

-- Verify changes and side effects as the database verifier owner.
do $$
declare expected_count integer := 13; successful_count integer; changed_count integer; history_added integer; audit_added integer;
begin
  select count(*) into successful_count from runtime_results where passed;
  if successful_count <> expected_count then raise exception 'FAIL: expected % runtime assertions, observed %',expected_count,successful_count; end if;

  if (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='admin_org')) <> 'ready_for_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='super_admin_org')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='lead_same')) <> 'ready_for_review' then
    raise exception 'FAIL: authorized status corrections did not persist within the transaction';
  end if;
  if (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='lead_cross')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='coach_denied')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='counselor_denied')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='couple_denied')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='inactive_denied')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='view_as_denied')) <> 'under_review'
    or (select status from public.intake_requests where id=(select request_id from runtime_requests where request_key='invite_guard')) <> 'under_review' then
    raise exception 'FAIL: a denied correction changed Intake status';
  end if;

  select count(*) into history_added
    from public.intake_request_status_history history join runtime_requests request on request.request_id=history.intake_request_id
   where history.from_status is not null;
  if history_added <> 3 then raise exception 'FAIL: expected exactly three successful correction history rows, observed %',history_added; end if;
  select count(*) into audit_added from public.audit_events event join runtime_requests request on request.request_id=event.entity_id
   where event.event_type='intake_request.status_corrected';
  if audit_added <> 3 then raise exception 'FAIL: expected exactly three correction audit events, observed %',audit_added; end if;

  if exists (
    select 1 from runtime_baselines baseline
    where baseline.notification_count <> (select count(*) from public.in_app_notifications notification where notification.intake_request_id=baseline.request_id)
       or baseline.delivery_count <> (select count(*) from public.notification_deliveries delivery where delivery.related_entity_type='intake_request' and delivery.related_entity_id=baseline.request_id)
  ) then raise exception 'FAIL: status correction created an additional Intake notification or email delivery record'; end if;

  if exists (
    select 1 from runtime_topic_baselines baseline
    where (select count(*) from realtime.messages message where message.topic=baseline.topic and message.event='dashboard_invalidated') <= baseline.message_count
  ) then raise exception 'FAIL: status corrections did not emit Dashboard invalidation on organization and both affected campus topics'; end if;
  if not exists (select 1 from pg_trigger trigger_row join pg_class relation on relation.oid=trigger_row.tgrelid where relation.oid='public.intake_requests'::regclass and trigger_row.tgname='notify_dashboard_intake_change' and not trigger_row.tgisinternal) then
    raise exception 'FAIL: Dashboard invalidation trigger is not installed';
  end if;
  if position('people:admin' in lower(pg_get_functiondef('private.notify_dashboard_intake_change()'::regprocedure)))=0
    or position('people:campus:' in lower(pg_get_functiondef('private.notify_dashboard_intake_change()'::regprocedure)))=0 then
    raise exception 'FAIL: Dashboard invalidation organization/campus routing is missing';
  end if;

  raise notice 'PASS: % authenticated role-context assertions; 3 status history rows; 3 audit rows; no status-correction notification/delivery side effects; Dashboard topics invalidated',successful_count;
end;
$$;

select assertion,passed from runtime_results order by assertion;
rollback;
