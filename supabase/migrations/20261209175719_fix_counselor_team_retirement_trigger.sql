-- Fix record-field access in the shared membership/assignment trigger function.
create or replace function private.guard_active_counselor_team_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_group uuid;
begin
  if tg_table_name = 'group_members' then
    if new.ended_at is not null then return new; end if;
    target_group := new.group_id;
  elsif tg_table_name = 'case_assignments' then
    if new.ended_at is not null then return new; end if;
    target_group := new.assigned_group_id;
  else
    raise exception 'Unsupported relation for Counselor team guard';
  end if;
  if target_group is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_group::text, 0));
  if exists (select 1 from public.groups where id = target_group and group_type = 'counselor_team' and not active) then
    raise exception 'Retired Counselor teams cannot receive memberships or assignments';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_active_counselor_team_reference() from public, anon, authenticated;
