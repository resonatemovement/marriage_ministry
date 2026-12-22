-- DEV rollback-only verifier. Expand the \ir directive before supabase db query.
begin;
\ir ../migrations/20261217120000_manual_onboarding_reminder_deliveries.sql

do $fixtures$
declare
  lead_id uuid := 'f8029bf4-178f-4b7d-9e2b-9d9823ae4754';
  admin_id uuid := '10af93d1-20c0-4fd7-948e-22ef36d39da7';
  target_id uuid := 'ac61e50e-8ab4-4d28-8d90-e9973e7705c5';
  partner_id uuid := '224916b5-89be-42d3-bbc0-34e9f2e62b40';
  scope_campus_id uuid := '7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca';
  group_id uuid;
  intake_id uuid;
  invitation_id uuid;
  status_id bigint;
  delivery_id uuid;
  token uuid := gen_random_uuid();
  target_email text;
  partner_email text;
begin
  if not exists(select 1 from public.profile_roles where profile_id=lead_id and role='campus_lead')
    or not exists(select 1 from public.profile_roles where profile_id=admin_id and role='admin')
    or not exists(select 1 from public.profile_roles where profile_id=target_id and role='couple')
    or not exists(select 1 from public.profile_roles where profile_id=partner_id and role='couple') then
    raise exception 'Existing DEV identity roles changed';
  end if;
  select lower(email) into target_email from public.profiles where id=target_id and campus_id=scope_campus_id;
  select lower(email) into partner_email from public.profiles where id=partner_id and campus_id=scope_campus_id;
  if target_email is null or partner_email is null then raise exception 'Existing DEV identity campuses changed'; end if;
  update public.profiles set status='onboarding',onboarding_completed_at=null where id in (admin_id,target_id);
  insert into public.groups(group_type,name,campus_id) values ('couple','Rollback reminder verification',scope_campus_id) returning id into group_id;
  insert into public.intake_requests(status,relationship_status,campus_id,currently_working_with_counselor,requested_support,goals,referral_source,invited_group_id)
  values ('invited','engaged',scope_campus_id,false,array['lay_counselor'],'Rollback reminder verification','website',group_id) returning id into intake_id;
  insert into public.intake_request_people(intake_request_id,person_position,first_name,last_name,email,phone,city)
  values (intake_id,'requester','Rollback','One',target_email,'5550101','Test'),(intake_id,'partner','Rollback','Two',partner_email,'5550102','Test');
  insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,status,invited_by,sent_at,accepted_at,auth_user_id)
  values (target_email,'Rollback','One','couple',scope_campus_id,group_id,'accepted',admin_id,clock_timestamp()-interval '8 days',clock_timestamp()-interval '7 days',target_id)
  returning id into invitation_id;
  insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,status,invited_by,sent_at,accepted_at,auth_user_id)
  values (partner_email,'Rollback','Two','couple',scope_campus_id,group_id,'accepted',admin_id,clock_timestamp()-interval '8 days',clock_timestamp()-interval '7 days',partner_id);
  select id into status_id from public.intake_request_status_history where intake_request_id=intake_id and to_status='invited' limit 1;
  update public.intake_request_status_history set changed_at=clock_timestamp()-interval '8 days' where id=status_id;
  insert into public.onboarding_reminder_deliveries(intake_request_id,invitation_id,invited_status_history_id,recipient_profile_id,recipient_email,state,claim_token,claimed_at,created_at)
  values (intake_id,invitation_id,status_id,target_id,target_email,'processing',token,clock_timestamp(),clock_timestamp()) returning id into delivery_id;
  perform set_config('manual_reminder_test.ctx',jsonb_build_object('lead',lead_id,'admin',admin_id,'target',target_id,'delivery',delivery_id,'token',token,'email',target_email)::text,true);
end;
$fixtures$;

set local role authenticated;
do $manual_checks$
declare c jsonb := current_setting('manual_reminder_test.ctx')::jsonb; denied boolean := false;
begin
  perform set_config('request.jwt.claim.sub',c->>'lead',true);
  begin perform public.request_manual_onboarding_reminder((c->>'admin')::uuid);
  exception when others then denied := sqlerrm = 'Not authorized or onboarding is complete'; end;
  assert denied, 'Protected Admin reminder request was not denied by authorization';
  raise notice 'PASS: protected administrative account denied';
  denied := false;
  begin perform public.request_manual_onboarding_reminder((c->>'target')::uuid);
  exception when others then denied := sqlerrm = 'Reminder cooldown is active'; end;
  assert denied, 'Automated delivery did not block manual request for 24 hours';
  raise notice 'PASS: automated to manual cooldown';
end;
$manual_checks$;

reset role;
update public.onboarding_reminder_deliveries set created_at=clock_timestamp()-interval '48 hours'
where id=(current_setting('manual_reminder_test.ctx')::jsonb->>'delivery')::uuid;
set local role service_role;
do $baseline$
declare c jsonb := current_setting('manual_reminder_test.ctx')::jsonb; allowed boolean;
begin
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  allowed := public.authorize_onboarding_reminder_delivery((c->>'delivery')::uuid,(c->>'token')::uuid,array[c->>'email']);
  assert allowed, 'Automated delivery fixture was not eligible before manual cooldown';
  raise notice 'PASS: automated authorization baseline eligible';
end;
$baseline$;

reset role;
insert into public.manual_onboarding_reminder_deliveries(profile_id,requested_by,recipient_email)
select (c->>'target')::uuid,(c->>'lead')::uuid,c->>'email' from (select current_setting('manual_reminder_test.ctx')::jsonb c) x;
set local role service_role;
do $reverse$
declare c jsonb := current_setting('manual_reminder_test.ctx')::jsonb; allowed boolean; category text;
begin
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  allowed := public.authorize_onboarding_reminder_delivery((c->>'delivery')::uuid,(c->>'token')::uuid,array[c->>'email']);
  select error_category into category from public.onboarding_reminder_deliveries where id=(c->>'delivery')::uuid;
  assert not allowed and category='manual_reminder_cooldown', 'Manual delivery did not block automated authorization for 24 hours';
  raise notice 'PASS: manual to automated cooldown';
end;
$reverse$;
rollback;
