-- Authorize a Campus Lead only for an onboarding profile in an active managed campus.
create or replace function private.can_manage_onboarding_recovery(target_profile public.profiles)
returns boolean language sql stable security definer set search_path = public, auth, private as $$
  select auth.uid() is not null and (
    private.current_user_has_role(array['admin','super_admin']::public.app_role[])
    or (private.current_user_has_role(array['campus_lead']::public.app_role[])
      and target_profile.status = 'onboarding'
      and target_profile.onboarding_completed_at is null
      and target_profile.campus_id is not null
      and private.current_user_oversees_campus(target_profile.campus_id)
      and exists (select 1 from public.campuses c where c.id = target_profile.campus_id and c.active)
      and exists (select 1 from public.profile_roles r where r.profile_id = target_profile.id and r.role in ('couple','coach','counselor'))
      and not exists (select 1 from public.profile_roles r where r.profile_id = target_profile.id and r.role in ('admin','super_admin','campus_lead','author')))
  );
$$;
revoke all on function private.can_manage_onboarding_recovery(public.profiles) from public, anon;
grant execute on function private.can_manage_onboarding_recovery(public.profiles) to authenticated;

create or replace function public.admin_assert_incomplete_profile(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, private
as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
begin
  select * into profile from public.profiles where id = target_profile_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if not private.can_manage_onboarding_recovery(profile) then raise exception 'Not authorized'; end if;
  if private.profile_has_complete_onboarding_requirements(profile) then raise exception 'Profile onboarding is already complete'; end if;
end;
$$;

create or replace function public.admin_update_incomplete_profile(target_profile_id uuid, target_first_name text, target_last_name text, target_phone text, target_campus_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, private
as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
  normalized_phone text := btrim(target_phone);
  phone_digits text;
begin
  select * into profile from public.profiles where id = target_profile_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if not private.can_manage_onboarding_recovery(profile) then raise exception 'Not authorized'; end if;
  if private.profile_has_complete_onboarding_requirements(profile) then raise exception 'Profile onboarding is already complete'; end if;
  if btrim(target_first_name) = '' or btrim(target_last_name) = '' then raise exception 'First and last name are required'; end if;
  phone_digits := regexp_replace(normalized_phone, '[^0-9]', '', 'g');
  if normalized_phone !~ '^[0-9+(). -]+$' or phone_digits !~ '^1[0-9]{10}$' then raise exception 'Enter a valid phone number'; end if;
  if private.current_user_has_role(array['campus_lead']::public.app_role[]) and not private.current_user_has_role(array['admin','super_admin']::public.app_role[]) and target_campus_id is distinct from profile.campus_id then raise exception 'Campus cannot be changed'; end if;
  if not exists (select 1 from public.campuses where id = target_campus_id and active) then raise exception 'Choose an active campus'; end if;
  update public.profiles set first_name = btrim(target_first_name), last_name = btrim(target_last_name), phone = normalized_phone, campus_id = target_campus_id where id = target_profile_id;
end;
$$;

create or replace function public.admin_set_profile_photo(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, storage, private
as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
  expected_path text := 'profiles/' || target_profile_id::text || '/avatar.avif';
begin
  select * into profile from public.profiles where id = target_profile_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if not private.can_manage_onboarding_recovery(profile) then raise exception 'Not authorized'; end if;
  if private.profile_has_complete_onboarding_requirements(profile) then raise exception 'Profile onboarding is already complete'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'profile-photos' and name = expected_path) then raise exception 'Profile photo is missing'; end if;
  update public.profiles set photo_path = expected_path where id = target_profile_id;
end;
$$;

create or replace function public.admin_complete_onboarding(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, private
as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
begin
  select * into profile from public.profiles where id = target_profile_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if not private.can_manage_onboarding_recovery(profile) then raise exception 'Not authorized'; end if;
  if cardinality(private.onboarding_completion_missing_requirements(profile)) > 0 then
    raise exception 'Complete all required onboarding requirements';
  end if;
  update public.profiles
  set status = 'active', onboarding_completed_at = now()
  where id = target_profile_id and status = 'onboarding' and onboarding_completed_at is null;
  if not found then raise exception 'Complete all required onboarding requirements'; end if;
end;
$$;

create or replace function public.admin_get_onboarding_readiness(target_profile_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, private
as $$
declare
  actor uuid := auth.uid();
  profile public.profiles%rowtype;
  missing text[];
  state_eligible boolean;
begin
  select * into profile from public.profiles where id = target_profile_id;
  if not found then raise exception 'Profile not found'; end if;
  if not private.can_manage_onboarding_recovery(profile) then raise exception 'Not authorized'; end if;
  state_eligible := profile.status = 'onboarding' and profile.onboarding_completed_at is null;
  missing := private.onboarding_completion_missing_requirements(profile);
  return jsonb_build_object(
    'eligible', cardinality(missing) = 0,
    'stateEligible', state_eligible,
    'missing', to_jsonb(missing)
  );
end;
$$;

revoke all on function public.admin_assert_incomplete_profile(uuid) from public, anon, authenticated;
revoke all on function public.admin_update_incomplete_profile(uuid,text,text,text,uuid) from public, anon, authenticated;
revoke all on function public.admin_set_profile_photo(uuid) from public, anon, authenticated;
revoke all on function public.admin_complete_onboarding(uuid) from public, anon, authenticated;
revoke all on function public.admin_get_onboarding_readiness(uuid) from public, anon, authenticated;
grant execute on function public.admin_assert_incomplete_profile(uuid), public.admin_update_incomplete_profile(uuid,text,text,text,uuid), public.admin_set_profile_photo(uuid), public.admin_complete_onboarding(uuid), public.admin_get_onboarding_readiness(uuid) to authenticated;
