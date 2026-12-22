-- Run after 20261222195800_allow_campus_lead_intake_invites.sql is installed.
-- All fixtures and RPC mutations are inside this transaction and explicitly rolled back.
begin;

do $$
declare invite_oid regprocedure := to_regprocedure('public.invite_intake_request(uuid)'); source text; config text[]; is_definer boolean;
begin
  if invite_oid is null then raise exception 'FAIL: Intake invite RPC is missing'; end if;
  select pg_get_functiondef(invite_oid), procedure.proconfig, procedure.prosecdef into source, config, is_definer from pg_proc procedure where procedure.oid=invite_oid;
  if not is_definer or not ('search_path=""'=any(coalesce(config,array[]::text[]))) then raise exception 'FAIL: RPC security configuration'; end if;
  if not has_function_privilege('authenticated',invite_oid,'EXECUTE') or has_function_privilege('anon',invite_oid,'EXECUTE') then raise exception 'FAIL: RPC grants'; end if;
  if position('private.current_user_can_manage_intake(target_request_id)' in lower(source))=0 or position('public.assert_view_as_writes_allowed()' in lower(source))=0 or position('for update' in lower(source))=0 or position('current_request.status <> ''under_review''' in lower(source))=0 or position('current_request.invited_group_id is not null' in lower(source))=0 or position('from auth.users' in lower(source))=0 or position('from public.profiles' in lower(source))=0 or position('from public.invitations' in lower(source))=0 or position('insert into public.intake_request_status_history' in lower(source))=0 or position('insert into public.audit_events' in lower(source))=0 then raise exception 'FAIL: invitation safeguard source contract'; end if;
end;
$$;

create temporary table actors on commit drop as
with eligible as (
 select p.id,r.role,
  (select a.campus_id from public.campus_lead_assignments a join public.campuses c on c.id=a.campus_id and c.active where a.profile_id=p.id and a.ended_at is null order by a.started_at limit 1) campus_id
 from public.profiles p join public.profile_roles r on r.profile_id=p.id where p.status='active' and r.role in ('admin','super_admin','campus_lead','coach','counselor','couple')
), chosen as (
 select
 (select id from eligible where role='admin' order by id limit 1) admin_id,
 (select id from eligible e where role='super_admin' and not exists(select 1 from private.super_admin_view_sessions s where s.actor_profile_id=e.id and s.status='active' and s.expires_at>now()) order by id limit 1) super_id,
 (select id from eligible e where role='super_admin' and not exists(select 1 from private.super_admin_view_sessions s where s.actor_profile_id=e.id and s.status='active' and s.expires_at>now()) and id<>(select id from eligible x where role='super_admin' and not exists(select 1 from private.super_admin_view_sessions s where s.actor_profile_id=x.id and s.status='active' and s.expires_at>now()) order by id limit 1) order by id limit 1) view_as_id,
 (select id from eligible where role='campus_lead' and campus_id is not null order by id limit 1) lead_id,
 (select campus_id from eligible where role='campus_lead' and campus_id is not null order by id limit 1) lead_campus,
 (select id from eligible where role='campus_lead' and campus_id=(select campus_id from eligible where role='campus_lead' and campus_id is not null order by id limit 1) and id<>(select id from eligible where role='campus_lead' and campus_id is not null order by id limit 1) order by id limit 1) inactive_lead_id,
 (select id from eligible where role='coach' order by id limit 1) coach_id,
 (select id from eligible where role='counselor' order by id limit 1) counselor_id,
 (select id from eligible where role='couple' order by id limit 1) couple_id,
 (select id from public.campuses where active and id<>(select campus_id from eligible where role='campus_lead' and campus_id is not null order by id limit 1) order by name limit 1) other_campus
) select * from chosen;

do $$ begin if not exists(select 1 from actors where admin_id is not null and super_id is not null and view_as_id is not null and lead_id is not null and inactive_lead_id is not null and coach_id is not null and counselor_id is not null and couple_id is not null and lead_campus is not null and other_campus is not null) then raise exception 'FAIL: required existing DEV identities/campuses unavailable'; end if; end $$;

insert into private.super_admin_view_sessions(actor_profile_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at)
select view_as_id,lead_id,'campus_lead','active',now(),now(),now()+interval '10 minutes',now()+interval '60 minutes' from actors;
create temporary table requests(request_key text primary key,id uuid not null unique,campus_id uuid,status public.intake_request_status not null) on commit drop;
insert into requests values
 ('admin',gen_random_uuid(),(select other_campus from actors),'under_review'),('super',gen_random_uuid(),(select other_campus from actors),'under_review'),('lead',gen_random_uuid(),(select lead_campus from actors),'under_review'),('cross',gen_random_uuid(),(select other_campus from actors),'under_review'),('inactive',gen_random_uuid(),(select lead_campus from actors),'under_review'),('coach',gen_random_uuid(),(select lead_campus from actors),'under_review'),('counselor',gen_random_uuid(),(select lead_campus from actors),'under_review'),('couple',gen_random_uuid(),(select lead_campus from actors),'under_review'),('view_as',gen_random_uuid(),(select lead_campus from actors),'under_review'),('invalid_status',gen_random_uuid(),(select lead_campus from actors),'ready_for_review'),('duplicate',gen_random_uuid(),(select lead_campus from actors),'under_review');
insert into public.intake_requests(id,status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,referral_source_other)
select id,status,'married',campus_id,false,array['lay_counselor'],'Transactional invite RPC verifier.','other','Rollback-only verifier.' from requests;
insert into public.intake_request_people(intake_request_id,person_position,first_name,last_name,email,phone,city)
select id,'requester'::public.intake_request_person_position,'Runtime','Requester',id::text||'-requester@example.invalid','0000000000','Verifier' from requests
union all select id,'partner'::public.intake_request_person_position,'Runtime','Partner',id::text||'-partner@example.invalid','0000000000','Verifier' from requests;
insert into public.invitations(email,first_name,last_name,intended_role,campus_id,invited_by)
select (select id::text from requests where request_key='duplicate')||'-requester@example.invalid','Runtime','Existing','couple'::public.app_role,campus_id,(select admin_id from actors) from requests where request_key='duplicate';
update public.profiles set status='deactivated',deactivated_at=now() where id=(select inactive_lead_id from actors);
create temporary table results(assertion text primary key) on commit drop;
grant select on actors,requests to authenticated,anon;
grant select,insert on results to authenticated,anon;
create temporary table counts on commit drop as select
 (select count(*) from public.in_app_notifications n join requests r on r.id=n.intake_request_id) notifications,
 (select count(*) from public.notification_deliveries d join requests r on r.id=d.related_entity_id where d.related_entity_type='intake_request') deliveries;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare actor uuid; request_id uuid; result jsonb; first_result jsonb; err text;
begin
 select admin_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='admin'; result:=public.invite_intake_request(request_id); if not coalesce((result->>'created')::boolean,false) then raise exception 'FAIL Admin did not create'; end if; insert into results values('Admin organization-wide success');
 select super_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='super'; result:=public.invite_intake_request(request_id); if not coalesce((result->>'created')::boolean,false) then raise exception 'FAIL Super Admin did not create'; end if; insert into results values('Super Admin organization-wide success');
 select lead_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='lead'; result:=public.invite_intake_request(request_id); if not coalesce((result->>'created')::boolean,false) then raise exception 'FAIL same-campus Campus Lead did not create'; end if; first_result:=result; insert into results values('Campus Lead same-campus success');
 result:=public.invite_intake_request(request_id); if coalesce((result->>'created')::boolean,true) or result->'invitation_ids' is distinct from first_result->'invitation_ids' then raise exception 'FAIL invitation retry was not idempotent'; end if; insert into results values('idempotent repeat returns same two invitations');
 select id into request_id from requests where request_key='cross'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL cross-campus succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%Not authorized%' then raise exception 'unexpected cross-campus result: %',err; end if; end; insert into results values('Campus Lead cross-campus denial');
 select inactive_lead_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='inactive'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL inactive user succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%Not authorized%' then raise exception 'unexpected inactive result: %',err; end if; end; insert into results values('inactive Campus Lead denial');
 select coach_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='coach'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL Coach succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%Not authorized%' then raise exception 'unexpected Coach result: %',err; end if; end; insert into results values('Coach denial');
 select counselor_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='counselor'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL Counselor succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%Not authorized%' then raise exception 'unexpected Counselor result: %',err; end if; end; insert into results values('Counselor denial');
 select couple_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='couple'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL Couple succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%Not authorized%' then raise exception 'unexpected Couple result: %',err; end if; end; insert into results values('Couple denial');
 select view_as_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='view_as'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL View As succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%viewing as another user%' then raise exception 'unexpected View As result: %',err; end if; end; insert into results values('View As denial');
 select lead_id into actor from actors; perform set_config('request.jwt.claim.sub',actor::text,true); select id into request_id from requests where request_key='invalid_status'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL invalid status succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%not ready to invite%' then raise exception 'unexpected status result: %',err; end if; end; insert into results values('Under Review-only eligibility');
 select id into request_id from requests where request_key='duplicate'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL duplicate email succeeded'; exception when others then get stacked diagnostics err=message_text; if err not like '%active user or pending invitation%' then raise exception 'unexpected duplicate result: %',err; end if; end; insert into results values('existing pending invitation prevents duplicate');
end;
$$;
reset role;
set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
do $$ declare request_id uuid; begin select id into request_id from requests where request_key='lead'; begin perform public.invite_intake_request(request_id); raise exception 'FAIL anonymous call succeeded'; exception when insufficient_privilege then null; end; insert into results values('anonymous EXECUTE denied'); end $$;
reset role;
do $$
declare created_count integer; invite_count integer; history_count integer; audit_count integer; invitation_audit_count integer;
begin
 select count(*) into created_count from results;
 if created_count<>13 then raise exception 'FAIL expected 13 executed assertions, saw %',created_count; end if;
 select count(*) into invite_count from public.invitations i join requests r on i.group_id=(select invited_group_id from public.intake_requests where id=r.id) where r.request_key in ('admin','super','lead');
 if invite_count<>6 then raise exception 'FAIL expected six created invitation rows, saw %',invite_count; end if;
 select count(*) into history_count from public.intake_request_status_history h join requests r on r.id=h.intake_request_id where h.to_status='invited'; if history_count<>3 then raise exception 'FAIL expected three invitation status history rows'; end if;
 select count(*) into audit_count from public.audit_events a join requests r on r.id=a.entity_id where a.event_type='intake_request.invited'; if audit_count<>3 then raise exception 'FAIL expected three Intake invitation audit events'; end if;
 select count(*) into invitation_audit_count from public.audit_events a join public.intake_requests request on request.invited_group_id=(a.details->>'group_id')::uuid join requests r on r.id=request.id where a.event_type='invitation.created' and r.request_key in ('admin','super','lead'); if invitation_audit_count<>6 then raise exception 'FAIL expected six invitation creation audit events'; end if;
 if exists(select 1 from counts c where c.notifications<>(select count(*) from public.in_app_notifications n join requests r on r.id=n.intake_request_id) or c.deliveries<>(select count(*) from public.notification_deliveries d join requests r on r.id=d.related_entity_id where d.related_entity_type='intake_request')) then raise exception 'FAIL unintended notifications or email delivery rows'; end if;
 raise notice 'PASS: % role-context and invitation assertions; 6 invitations, 3 status-history rows, 3 request and 6 invitation audit events; no notification/delivery change',created_count;
end;
$$;
select assertion from results order by assertion;
rollback;
