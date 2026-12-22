-- Rollback-only DEV rehearsal. Replace the marker with the approved migration,
-- then execute this entire file as one request against the linked DEV project.
begin;
-- APPROVED_PERSONALIZED_WELCOME_PREFERENCES_MIGRATION_SQL

create temporary table welcome_verification_results(assertion text primary key, result text not null);
grant select, insert on welcome_verification_results to authenticated, anon;

do $before$
declare
  actor_id uuid;
  other_id uuid;
begin
  select id into actor_id from public.profiles
  where status='active' and onboarding_completed_at is not null order by id limit 1;
  select id into other_id from public.profiles
  where status='active' and id <> actor_id order by id limit 1;
  if actor_id is null or other_id is null then
    raise exception 'Need two existing DEV profiles and one completed active profile';
  end if;
  perform set_config('welcome_verify.actor_id', actor_id::text, true);
  perform set_config('welcome_verify.other_id', other_id::text, true);
  perform set_config('welcome_verify.profiles_hash', (select md5(coalesce(string_agg(to_jsonb(p)::text, E'\n' order by p.id),'')) from public.profiles p), true);
  perform set_config('welcome_verify.auth_users_hash', (select md5(coalesce(string_agg(jsonb_build_array(u.id,u.email,u.updated_at)::text, E'\n' order by u.id),'')) from auth.users u), true);
  perform set_config('welcome_verify.roles_hash', (select md5(coalesce(string_agg(to_jsonb(r)::text, E'\n' order by r.profile_id,r.role),'')) from public.profile_roles r), true);
  perform set_config('welcome_verify.members_hash', (select md5(coalesce(string_agg(to_jsonb(m)::text, E'\n' order by m.group_id,m.profile_id),'')) from public.group_members m), true);
  perform set_config('welcome_verify.assignments_hash', (select md5(coalesce(string_agg(to_jsonb(a)::text, E'\n' order by a.id),'')) from public.case_assignments a), true);
  insert into welcome_verification_results values ('fixture_selection','PASS');
end;
$before$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('welcome_verify.actor_id'), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

do $authenticated$
declare
  first_dismissal timestamptz;
  repeated_dismissal timestamptz;
  denied boolean := false;
begin
  if not has_function_privilege(current_user, 'public.dismiss_first_login_welcome()', 'EXECUTE') then
    raise exception 'Authenticated RPC execute grant is missing';
  end if;
  if not public.dismiss_first_login_welcome() then raise exception 'First dismissal returned false'; end if;
  select welcome_dismissed_at into first_dismissal from public.user_experience_preferences
  where profile_id=auth.uid();
  if first_dismissal is null then raise exception 'Owner dismissal was not persisted'; end if;
  if not public.dismiss_first_login_welcome() then raise exception 'Repeated dismissal returned false'; end if;
  select welcome_dismissed_at into repeated_dismissal from public.user_experience_preferences
  where profile_id=auth.uid();
  if repeated_dismissal is distinct from first_dismissal then raise exception 'Repeated dismissal changed the original timestamp'; end if;
  if (select count(*) from public.user_experience_preferences) <> 1 then
    raise exception 'Authenticated user can see another profile preference or own row is missing';
  end if;
  begin
    update public.user_experience_preferences set welcome_dismissed_at=null
    where profile_id=current_setting('welcome_verify.other_id')::uuid;
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Direct modification of another user preference was not denied'; end if;
  if has_table_privilege(current_user,'public.user_experience_preferences','UPDATE')
    or has_table_privilege(current_user,'public.user_experience_preferences','INSERT')
    or has_table_privilege(current_user,'public.user_experience_preferences','DELETE') then
    raise exception 'Authenticated has unexpected direct write privileges';
  end if;
  insert into welcome_verification_results values ('authenticated_own_persist','PASS');
  insert into welcome_verification_results values ('other_user_write_denied','PASS');
  insert into welcome_verification_results values ('repeat_dismissal_idempotent','PASS');
  insert into welcome_verification_results values ('authenticated_rpc_grant','PASS');
end;
$authenticated$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);
do $anonymous$
declare denied boolean := false;
begin
  if has_function_privilege(current_user,'public.dismiss_first_login_welcome()','EXECUTE') then
    raise exception 'Anonymous role unexpectedly has RPC execute privilege';
  end if;
  if has_table_privilege(current_user,'public.user_experience_preferences','SELECT') then
    raise exception 'Anonymous role unexpectedly has preference read privilege';
  end if;
  begin perform public.dismiss_first_login_welcome();
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Anonymous RPC invocation was not denied'; end if;
  insert into welcome_verification_results values ('anonymous_denied','PASS');
end;
$anonymous$;

reset role;
do $preservation$
declare
  actor uuid := current_setting('welcome_verify.actor_id')::uuid;
  other_id uuid := current_setting('welcome_verify.other_id')::uuid;
  fn record;
begin
  if (select count(*) from public.user_experience_preferences) <> 1
    or not exists(select 1 from public.user_experience_preferences where profile_id=actor and welcome_dismissed_at is not null)
    or exists(select 1 from public.user_experience_preferences where profile_id=other_id) then
    raise exception 'Preference rows escaped the signed-in owner scope';
  end if;
  if md5(coalesce((select string_agg(to_jsonb(p)::text, E'\n' order by p.id) from public.profiles p),'')) <> current_setting('welcome_verify.profiles_hash')
    or md5(coalesce((select string_agg(jsonb_build_array(u.id,u.email,u.updated_at)::text, E'\n' order by u.id) from auth.users u),'')) <> current_setting('welcome_verify.auth_users_hash')
    or md5(coalesce((select string_agg(to_jsonb(r)::text, E'\n' order by r.profile_id,r.role) from public.profile_roles r),'')) <> current_setting('welcome_verify.roles_hash')
    or md5(coalesce((select string_agg(to_jsonb(m)::text, E'\n' order by m.group_id,m.profile_id) from public.group_members m),'')) <> current_setting('welcome_verify.members_hash')
    or md5(coalesce((select string_agg(to_jsonb(a)::text, E'\n' order by a.id) from public.case_assignments a),'')) <> current_setting('welcome_verify.assignments_hash') then
    raise exception 'Profiles/onboarding, roles, memberships, or assignments changed';
  end if;
  select * into fn from pg_proc where oid='public.dismiss_first_login_welcome()'::regprocedure;
  if not fn.prosecdef or not (coalesce(fn.proconfig,array[]::text[]) @> array['search_path=""']::text[]) then
    raise exception 'RPC must be SECURITY DEFINER with an empty search_path';
  end if;
  if not has_function_privilege('authenticated','public.dismiss_first_login_welcome()','EXECUTE')
    or has_function_privilege('anon','public.dismiss_first_login_welcome()','EXECUTE') then
    raise exception 'RPC execution grants differ from the approved migration';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.user_experience_preferences'::regclass)
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='user_experience_preferences' and policyname='user_experience_preferences_owner_read') then
    raise exception 'Preference owner-read RLS is missing';
  end if;
  insert into welcome_verification_results values ('existing_data_unchanged','PASS');
  insert into welcome_verification_results values ('owner_read_rls','PASS');
  insert into welcome_verification_results values ('rpc_security_and_grants','PASS');
end;
$preservation$;

select json_agg(json_build_object('assertion',assertion,'result',result) order by assertion) as rollback_only_assertions
from welcome_verification_results;
rollback;
