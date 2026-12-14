-- Keep historical memberships and other operational team types unchanged.
-- Stop before installing the guard if existing active Counselor Teams overlap.
begin;

lock table public.group_members, public.groups in share row exclusive mode;
do $$
begin
  if exists (
    select 1
    from public.group_members m
    join public.groups g on g.id = m.group_id
    where m.ended_at is null and g.active and g.group_type = 'counselor_team'
    group by m.profile_id
    having count(distinct m.group_id) > 1
  ) then
    raise exception 'Resolve duplicate active Counselor Team memberships before applying this migration';
  end if;
end;
$$;

create or replace function private.guard_unique_active_counselor_membership()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare team_type public.group_type; team_active boolean;
begin
  if new.ended_at is not null then return new; end if;
  -- Coordinate with team reactivation/type changes in the same transaction.
  select g.group_type, g.active into team_type, team_active
  from public.groups g where g.id = new.group_id for share;
  if team_type <> 'counselor_team' or not team_active then return new; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.profile_id::text, 73111));
  if exists (
    select 1 from public.group_members m
    join public.groups g on g.id = m.group_id
    where m.profile_id = new.profile_id and m.id <> new.id
      and m.ended_at is null and g.active and g.group_type = 'counselor_team'
      and m.group_id <> new.group_id
  ) then
    raise exception 'Profile already belongs to another active Counselor Team';
  end if;
  return new;
end;
$$;

create trigger guard_unique_active_counselor_membership
before insert or update of group_id, profile_id, ended_at on public.group_members
for each row execute function private.guard_unique_active_counselor_membership();

create or replace function private.guard_counselor_team_reactivation()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare member_profile uuid;
begin
  if new.active and new.group_type = 'counselor_team'
     and (not old.active or old.group_type <> 'counselor_team') then
    -- Sorted locks avoid inversions when a team has two members.
    for member_profile in
      select distinct m.profile_id from public.group_members m
      where m.group_id = new.id and m.ended_at is null order by m.profile_id
    loop
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(member_profile::text, 73111));
      if exists (
        select 1 from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.profile_id = member_profile and m.ended_at is null
          and m.group_id <> new.id and g.active and g.group_type = 'counselor_team'
      ) then
        raise exception 'Profile already belongs to another active Counselor Team';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create trigger guard_counselor_team_reactivation
before update of active, group_type on public.groups
for each row execute function private.guard_counselor_team_reactivation();

revoke all on function private.guard_unique_active_counselor_membership() from public, anon, authenticated;
revoke all on function private.guard_counselor_team_reactivation() from public, anon, authenticated;

commit;
