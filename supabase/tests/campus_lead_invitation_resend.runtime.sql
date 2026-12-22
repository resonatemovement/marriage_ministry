-- DEV only. Replace marker with approved migration; every fixture is rolled back.
begin;
-- APPROVED_MIGRATION_SQL
create temporary table resend_verification(test text primary key, result text not null) on commit drop;
grant select, insert on resend_verification to authenticated;
do $fixtures$
declare
  lead_id uuid := 'f8029bf4-178f-4b7d-9e2b-9d9823ae4754';
  admin_id uuid := '10af93d1-20c0-4fd7-948e-22ef36d39da7';
  home_campus uuid := '7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca';
  other_campus uuid;
  group_id uuid;
  invitation_id uuid;
  ids jsonb := '{}'::jsonb;
  role_name text;
  state_name text;
  admin_email text;
begin
  if not exists(select 1 from public.profile_roles where profile_id=lead_id and role='campus_lead')
    or not exists(select 1 from public.profile_roles where profile_id=admin_id and role='admin')
    or not private.current_user_oversees_campus(home_campus) then
    -- The last check depends on auth context, so scope is asserted below.
    if not exists(select 1 from public.profile_roles where profile_id=lead_id and role='campus_lead') then raise exception 'DEV Campus Lead identity missing'; end if;
    if not exists(select 1 from public.profile_roles where profile_id=admin_id and role='admin') then raise exception 'DEV Admin identity missing'; end if;
  end if;
  select id into other_campus from public.campuses where id<>home_campus and active order by id limit 1;
  if other_campus is null then raise exception 'Cross-campus fixture unavailable'; end if;
  select email into admin_email from public.profiles where id=admin_id;
  if not exists(select 1 from public.profiles where id='919448f9-b71a-41dc-8b07-c36d2057c79f' and status='invited' and campus_id is null) then
    raise exception 'Lynda pre-acceptance profile no longer has a null campus';
  end if;
  foreach role_name in array array['couple','coach','counselor'] loop
    insert into public.groups(group_type,name,campus_id)
    values ((case role_name when 'couple' then 'couple' when 'coach' then 'coach_team' else 'counselor_team' end)::public.group_type,
      'Rollback resend '||role_name,home_campus) returning id into group_id;
    insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status)
    values ('resend-rollback-'||role_name||'-'||substr(gen_random_uuid()::text,1,8)||'@example.test','Rollback',initcap(role_name),role_name::public.app_role,home_campus,group_id,admin_id,'pending')
    returning id into invitation_id;
    ids := ids||jsonb_build_object(role_name,invitation_id::text,role_name||'_group',group_id::text);
  end loop;
  insert into public.groups(group_type,name,campus_id) values ('coach_team','Rollback cross campus',other_campus) returning id into group_id;
  insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status)
  values ('resend-rollback-cross-'||substr(gen_random_uuid()::text,1,8)||'@example.test','Rollback','Cross','coach',other_campus,group_id,admin_id,'pending') returning id into invitation_id;
  ids := ids||jsonb_build_object('cross',invitation_id::text);
  insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status,auth_user_id)
  values (admin_email,'Rollback','Protected','couple',home_campus,(ids->>'couple_group')::uuid,admin_id,'pending',admin_id)
  returning id into invitation_id;
  ids := ids||jsonb_build_object('protected',invitation_id::text);
  foreach state_name in array array['accepted','expired','revoked'] loop
    insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status,accepted_at,revoked_at)
    values ('resend-rollback-'||state_name||'-'||substr(gen_random_uuid()::text,1,8)||'@example.test','Rollback',initcap(state_name),'couple',home_campus,(ids->>'couple_group')::uuid,admin_id,state_name::public.invitation_status,
      case when state_name='accepted' then now() else null end,case when state_name='revoked' then now() else null end)
    returning id into invitation_id;
    ids := ids||jsonb_build_object(state_name,invitation_id::text);
  end loop;
  perform set_config('resend_test.ids',ids::text,true);
end;
$fixtures$;
set local role authenticated;
do $checks$
declare
  ids jsonb := current_setting('resend_test.ids')::jsonb;
  role_name text;
  state_name text;
  error_text text;
  duplicate_denied boolean;
  invite_id uuid;
  summary record;
  lynda_id uuid := '6f24f242-d063-4952-9767-d985c1317ac3';
begin
  perform set_config('request.jwt.claim.sub','f8029bf4-178f-4b7d-9e2b-9d9823ae4754',true);
  foreach role_name in array array['couple','coach','counselor'] loop
    invite_id := (ids->>role_name)::uuid;
    if not exists(select 1 from public.get_campus_lead_invitation_for_resend(invite_id)) then raise exception 'Same campus % denied',role_name; end if;
    if not exists(select 1 from public.get_campus_lead_pending_group_invitations((ids->>(role_name||'_group'))::uuid) where invitation_id=invite_id) then raise exception 'Directory % missing',role_name; end if;
    insert into resend_verification values ('same_campus_'||role_name,'PASS');
  end loop;
  perform set_config('request.jwt.claim.sub','0317d343-cd99-473e-ad94-02fc79107da5',true);
  if not exists(select 1 from public.get_campus_lead_invitation_for_resend(lynda_id) where id=lynda_id and intended_role='coach') then
    raise exception 'Lynda null-campus pending invitation was not eligible';
  end if;
  select * into summary from public.get_campus_lead_pending_group_invitations('4f7bd5b9-f6d7-4f2b-bf79-5464ad7943cb') where invitation_id=lynda_id;
  if summary.invitation_id is null or summary.last_delivery_succeeded_at is null or summary.delivery_error_category is not null then
    raise exception 'Lynda authorized delivery history was not returned';
  end if;
  insert into resend_verification values ('lynda_null_campus','PASS');
  perform set_config('request.jwt.claim.sub','f8029bf4-178f-4b7d-9e2b-9d9823ae4754',true);
  foreach state_name in array array['cross','protected','accepted','expired','revoked'] loop
    error_text := null;
    begin perform public.get_campus_lead_invitation_for_resend((ids->>state_name)::uuid);
    exception when others then error_text := sqlerrm; end;
    if error_text is distinct from 'Not authorized to resend this invitation' then raise exception '% was allowed: %',state_name,error_text; end if;
    insert into resend_verification values ('denied_'||state_name,'PASS');
    error_text := null;
    begin perform public.record_campus_lead_invitation_resend((ids->>state_name)::uuid);
    exception when others then error_text := sqlerrm; end;
    if error_text is distinct from 'Not authorized' then raise exception '% writer was allowed: %',state_name,error_text; end if;
  end loop;
  invite_id := (ids->>'couple')::uuid;
  perform public.record_campus_lead_invitation_delivery(invite_id,null,false,'provider_unavailable');
  select * into summary from public.get_campus_lead_pending_group_invitations((ids->>'couple_group')::uuid) where invitation_id=invite_id;
  if summary.delivery_error_category <> 'provider_unavailable' or summary.last_delivery_succeeded_at is not null then raise exception 'Failure history mismatch'; end if;
  insert into resend_verification values ('failure_history','PASS');
  error_text := null;
  begin perform public.record_campus_lead_invitation_auth_identity(invite_id,'10af93d1-20c0-4fd7-948e-22ef36d39da7');
  exception when others then error_text := sqlerrm; end;
  if error_text is distinct from 'Auth identity does not match invitation' then raise exception 'Mismatched auth identity allowed: %',error_text; end if;
  insert into resend_verification values ('mismatched_identity','PASS');
  error_text := null;
  begin perform public.record_campus_lead_invitation_delivery(invite_id,'10af93d1-20c0-4fd7-948e-22ef36d39da7',true,null);
  exception when others then error_text := sqlerrm; end;
  if error_text is distinct from 'Auth identity does not match invitation' then raise exception 'Mismatched delivery identity allowed: %',error_text; end if;
  insert into resend_verification values ('mismatched_delivery_identity','PASS');
  perform set_config('request.jwt.claim.sub','0317d343-cd99-473e-ad94-02fc79107da5',true);
  error_text := null;
  begin perform public.get_campus_lead_invitation_for_resend(invite_id);
  exception when others then error_text := sqlerrm; end;
  if error_text is distinct from 'Not authorized to resend this invitation' then raise exception 'Cross-campus Campus Lead actor allowed'; end if;
  insert into resend_verification values ('cross_campus_actor','PASS');
  perform set_config('request.jwt.claim.sub','10af93d1-20c0-4fd7-948e-22ef36d39da7',true);
  error_text := null;
  begin perform public.get_campus_lead_invitation_for_resend(invite_id);
  exception when others then error_text := sqlerrm; end;
  if error_text is distinct from 'Not authorized to resend this invitation' then raise exception 'Admin-only actor allowed through Campus Lead RPC'; end if;
  insert into resend_verification values ('unauthorized_actor','PASS');
  perform public.record_invitation_resend(invite_id);
  insert into resend_verification values ('admin_resend_path','PASS');
  duplicate_denied := false;
  begin
    insert into public.invitations(email,first_name,last_name,intended_role,campus_id,group_id,invited_by,status)
    select email,'Duplicate','Blocked',intended_role,campus_id,group_id,invited_by,'pending' from public.invitations where id=invite_id;
  exception when unique_violation then duplicate_denied := true; end;
  if not duplicate_denied then raise exception 'Duplicate pending invitation email was allowed'; end if;
  insert into resend_verification values ('duplicate_pending_email','PASS');
end;
$checks$;
reset role;
select json_agg(row_to_json(r) order by test) as assertions from resend_verification r;
rollback;
