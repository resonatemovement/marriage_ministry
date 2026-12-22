-- DEV rehearsal only: expand both pending migrations in dependency order at marker.
-- Execute this body inside one BEGIN/ROLLBACK; no Auth or provider calls.
begin;
-- APPROVED_PENDING_AND_MEMBER_ORDER_MIGRATIONS_SQL
create temporary table pending_edit_verification(assertion text primary key, result text not null) on commit drop;
create temporary table pending_edit_state(key text primary key, value text not null) on commit drop;
grant select, insert, update on pending_edit_verification, pending_edit_state to authenticated;
do $fixtures$
declare
  home uuid := '7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca';
  away uuid := '22ca6a32-ea17-4606-9b5f-c6eda70fd509';
  actor uuid := '10af93d1-20c0-4fd7-948e-22ef36d39da7';
  suffix text := substr(gen_random_uuid()::text,1,8);
  role_name text;
  g uuid;
  inv uuid;
  ids jsonb := '{}'::jsonb;
  target_campus uuid;
begin
  foreach role_name in array array['coach','counselor','couple','cross','protected','accepted','expired','revoked'] loop
    target_campus := case when role_name='cross' then away else home end;
    if role_name <> 'protected' then
      insert into public.groups(campus_id,group_type,name) values(target_campus,
        (case when role_name='couple' then 'couple' when role_name='counselor' then 'counselor_team' else 'coach_team' end)::public.group_type,
        'Rollback pending edit '||role_name||' '||suffix) returning id into g;
    else g := null; end if;
    insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by)
    values('rollback-edit-'||role_name||'-'||suffix||'@example.test','Old',initcap(role_name),
      (case when role_name='protected' then 'super_admin' when role_name in ('cross','accepted','expired','revoked') then 'coach' else role_name end)::public.app_role,
      target_campus,g,actor) returning id into inv;
    ids := ids||jsonb_build_object(role_name,inv::text,role_name||'_email','rollback-edit-'||role_name||'-'||suffix||'@example.test');
    if role_name='accepted' then update public.invitations set status='accepted',accepted_at=now() where id=inv; end if;
    if role_name='expired' then update public.invitations set status='expired' where id=inv; end if;
    if role_name='revoked' then update public.invitations set status='revoked',revoked_at=now() where id=inv; end if;
  end loop;
  perform set_config('pending_edit.ids',ids::text,true);
  insert into pending_edit_verification values ('fixture_roles','PASS');
end;
$fixtures$;
set local role authenticated;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $checks$
declare
  ids jsonb := current_setting('pending_edit.ids')::jsonb;
  claim jsonb;
  result jsonb;
  denied boolean;
  role_name text;
begin
  claim := public.begin_pending_invitation_edit((ids->>'coach')::uuid,'Old','Coach',ids->>'coach_email',null,null,
    'New','Coach',ids->>'coach_email','', '');
  result := public.finish_pending_invitation_edit((claim->>'claim_id')::uuid);
  if result->>'email_changed' <> 'false' then raise exception 'Name-only edit rotated email'; end if;
  insert into pending_edit_verification values ('name_only_link_preserved','PASS');
  denied := false;
  begin perform public.begin_pending_invitation_edit((ids->>'coach')::uuid,'Old','Coach',ids->>'coach_email',null,null,
    'Again','Coach',ids->>'coach_email','',''); exception when others then denied := true; end;
  if not denied then raise exception 'Stale edit accepted'; end if;
  insert into pending_edit_verification values ('stale_edit_denied','PASS');
  denied := false;
  begin perform public.begin_pending_invitation_edit((ids->>'coach')::uuid,'New','Coach',ids->>'coach_email',null,null,
    'Again','Coach',ids->>'counselor_email','',''); exception when others then denied := true; end;
  if not denied then raise exception 'Duplicate email accepted'; end if;
  insert into pending_edit_verification values ('duplicate_email_denied','PASS');
  claim := public.begin_pending_invitation_edit((ids->>'counselor')::uuid,'Old','Counselor',ids->>'counselor_email',null,null,
    'New','Counselor','corrected-'||(ids->>'counselor_email'),'+15105550123','');
  result := public.finish_pending_invitation_edit((claim->>'claim_id')::uuid);
  if result->>'email_changed' <> 'true' then raise exception 'Email correction not recorded'; end if;
  insert into pending_edit_verification values ('email_correction_no_auth_identity','PASS');
  foreach role_name in array array['accepted','expired','revoked','protected'] loop
    denied := false;
    begin perform public.begin_pending_invitation_edit((ids->>role_name)::uuid,'Old',initcap(role_name),ids->>(role_name||'_email'),null,null,
      'New',initcap(role_name),ids->>(role_name||'_email'),'',''); exception when others then denied := true; end;
    if not denied then raise exception '% edit accepted',role_name; end if;
    insert into pending_edit_verification values (role_name||'_denied','PASS');
  end loop;
  claim := public.begin_pending_invitation_edit((ids->>'coach')::uuid,'New','Coach',ids->>'coach_email',null,null,
    'Held','Coach',ids->>'coach_email','','');
  insert into pending_edit_state values ('held_claim',claim->>'claim_id');
  insert into pending_edit_verification values ('claim_reserved','PASS');
end;
$checks$;
reset role;
do $guard$
declare ids jsonb := current_setting('pending_edit.ids')::jsonb; denied boolean := false;
begin
  begin update public.invitations set status='accepted',accepted_at=now() where id=(ids->>'coach')::uuid;
  exception when others then denied := true; end;
  if not denied then raise exception 'Concurrent acceptance was not guarded'; end if;
  if not exists(select 1 from private.pending_invitation_edit_claims where invitation_id=(ids->>'coach')::uuid) then
    raise exception 'Interrupted claim did not persist in transaction'; end if;
  insert into pending_edit_verification values ('acceptance_guard_and_held_claim','PASS');
end;
$guard$;
set local role authenticated;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $release$
begin
  perform public.cancel_pending_invitation_edit((select value::uuid from pending_edit_state where key='held_claim'));
  insert into pending_edit_verification values ('interrupted_claim_cancelled','PASS');
end;
$release$;
set local "request.jwt.claim.sub" = 'f8029bf4-178f-4b7d-9e2b-9d9823ae4754';
do $lead$
declare ids jsonb := current_setting('pending_edit.ids')::jsonb; claim jsonb; denied boolean := false;
begin
  claim := public.begin_pending_invitation_edit((ids->>'couple')::uuid,'Old','Couple',ids->>'couple_email',null,null,
    'New','Couple',ids->>'couple_email','+15105550124','male');
  perform public.finish_pending_invitation_edit((claim->>'claim_id')::uuid);
  insert into pending_edit_verification values ('campus_lead_couple_phone_gender','PASS');
  begin perform public.begin_pending_invitation_edit((ids->>'cross')::uuid,'Old','Cross',ids->>'cross_email',null,null,
    'New','Cross',ids->>'cross_email','',''); exception when others then denied := true; end;
  if not denied then raise exception 'Cross-campus edit accepted'; end if;
  insert into pending_edit_verification values ('cross_campus_denied','PASS');
end;
$lead$;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000000';
do $unauthorized$
declare ids jsonb := current_setting('pending_edit.ids')::jsonb; denied boolean := false;
begin
  begin perform public.begin_pending_invitation_edit((ids->>'coach')::uuid,'New','Coach',ids->>'coach_email',null,null,
    'Again','Coach',ids->>'coach_email','',''); exception when others then denied := true; end;
  if not denied then raise exception 'Unauthorized edit accepted'; end if;
  insert into pending_edit_verification values ('unauthorized_denied','PASS');
end;
$unauthorized$;
reset role;
do $state$
declare ids jsonb := current_setting('pending_edit.ids')::jsonb;
begin
  if exists(select 1 from private.pending_invitation_edit_claims where invitation_id=(ids->>'coach')::uuid) then
    raise exception 'Cancelled claim remains'; end if;
  if not exists(select 1 from public.invitations where id=(ids->>'coach')::uuid and first_name='New' and email=ids->>'coach_email' and status='pending')
    or not exists(select 1 from public.invitations where id=(ids->>'counselor')::uuid and first_name='New' and email='corrected-'||(ids->>'counselor_email') and phone='+15105550123')
    or not exists(select 1 from public.invitations where id=(ids->>'couple')::uuid and first_name='New' and phone='+15105550124' and gender='male') then
    raise exception 'Edited invitation state mismatch'; end if;
  if (select count(*) from public.audit_events where event_type='invitation.details_updated' and entity_id in ((ids->>'coach')::uuid,(ids->>'counselor')::uuid,(ids->>'couple')::uuid))<>3 then
    raise exception 'Expected three edit audit events'; end if;
  insert into pending_edit_verification values ('state_and_audit_verified','PASS');
end;
$state$;
do $interrupted_fixture$
declare
  ids jsonb := current_setting('pending_edit.ids')::jsonb;
  linked_email text;
  held uuid;
begin
  -- Model an already-rotated Auth email with a transactional claim only.
  -- No Auth row or API is changed during this rehearsal.
  select lower(email) into linked_email from auth.users where id='26e55e37-b4dd-42b0-8bdf-859e1045d465';
  if linked_email is null or linked_email=ids->>'cross_email' then raise exception 'Recovery fixture identity unavailable'; end if;
  insert into private.pending_invitation_edit_claims(
    invitation_id,actor_id,old_first_name,old_last_name,old_email,new_first_name,new_last_name,new_email,auth_user_id
  ) values ((ids->>'cross')::uuid,'10af93d1-20c0-4fd7-948e-22ef36d39da7','Old','Cross',ids->>'cross_email',
    'New','Cross',linked_email,'26e55e37-b4dd-42b0-8bdf-859e1045d465') returning claim_id into held;
  insert into pending_edit_state values ('recovery_claim',held::text);
end;
$interrupted_fixture$;
set local role authenticated;
set local "request.jwt.claim.sub" = '10af93d1-20c0-4fd7-948e-22ef36d39da7';
do $recovery_guard$
declare denied boolean := false;
begin
  begin perform public.cancel_pending_invitation_edit((select value::uuid from pending_edit_state where key='recovery_claim'));
  exception when others then denied := true; end;
  if not denied then raise exception 'Post-Auth-change claim was released'; end if;
  insert into pending_edit_verification values ('post_auth_change_claim_requires_recovery','PASS');
end;
$recovery_guard$;
reset role;
do $recovery_state$
begin
  if not exists(select 1 from private.pending_invitation_edit_claims
    where claim_id=(select value::uuid from pending_edit_state where key='recovery_claim')) then
    raise exception 'Held recovery claim disappeared'; end if;
  insert into pending_edit_verification values ('held_recovery_claim_preserved','PASS');
end;
$recovery_state$;
select jsonb_agg(jsonb_build_object('assertion',assertion,'result',result) order by assertion) as pending_edit_assertions from pending_edit_verification;
rollback;
