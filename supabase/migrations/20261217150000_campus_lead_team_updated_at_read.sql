-- Return only team IDs and update timestamps within an authorized campus scope.
create or replace function public.get_campus_lead_team_updated_at(target_campus_id uuid)
returns table(team_id uuid, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead', 'admin', 'super_admin']::public.app_role[])
    or not private.current_user_oversees_campus(target_campus_id) then
    raise exception 'Not authorized to view campus staff directory';
  end if;

  return query
  select team.id, team.updated_at
  from public.groups team
  where team.campus_id = target_campus_id
    and team.group_type in ('coach_team', 'counselor_team')
    and team.active
  order by team.group_type, team.name, team.id;
end;
$$;

revoke all on function public.get_campus_lead_team_updated_at(uuid) from public, anon;
grant execute on function public.get_campus_lead_team_updated_at(uuid) to authenticated;
comment on function public.get_campus_lead_team_updated_at(uuid) is
  'Returns only IDs and update timestamps for active Coach/Counselor teams after validating role and target campus scope.';
