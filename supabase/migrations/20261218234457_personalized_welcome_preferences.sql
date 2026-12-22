-- Persist first-login welcome dismissal per signed-in profile across devices.
create table public.user_experience_preferences (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  welcome_dismissed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_experience_preferences enable row level security;
revoke all on public.user_experience_preferences from public, anon, authenticated;
grant select on public.user_experience_preferences to authenticated;

create policy user_experience_preferences_owner_read
  on public.user_experience_preferences for select to authenticated
  using (profile_id = (select auth.uid()));

create or replace function public.dismiss_first_login_welcome()
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.profiles p where p.id=actor and p.status='active' and p.onboarding_completed_at is not null
  ) then raise exception 'Welcome dismissal is unavailable'; end if;
  insert into public.user_experience_preferences(profile_id,welcome_dismissed_at,updated_at)
  values(actor,now(),now())
  on conflict(profile_id) do update set welcome_dismissed_at=coalesce(public.user_experience_preferences.welcome_dismissed_at,excluded.welcome_dismissed_at),updated_at=now();
  return true;
end;
$$;
revoke all on function public.dismiss_first_login_welcome() from public, anon;
grant execute on function public.dismiss_first_login_welcome() to authenticated;
