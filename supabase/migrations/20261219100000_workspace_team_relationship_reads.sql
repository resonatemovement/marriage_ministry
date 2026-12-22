-- Read-only relationship labels for a signed-in Coach or Counselor workspace.
-- Names are returned only for the caller's own active team/campus graph.
create or replace function public.get_current_workspace_team_relationships(target_workspace text)
returns table (
  relationship_type text,
  team_id uuid,
  group_type public.group_type,
  team_name text,
  campus_name text,
  group_members jsonb,
  invitations jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select auth.uid() as profile_id,
      exists (select 1 from public.profiles profile where profile.id = auth.uid() and profile.status = 'active') as is_active,
      private.current_user_has_role(array['coach']::public.app_role[]) as is_coach,
      private.current_user_has_role(array['counselor']::public.app_role[]) as is_counselor
  ),
  active_staff_teams as (
    select team.id, team.group_type, team.campus_id
    from public.groups team
    join public.group_members membership on membership.group_id = team.id
      and membership.profile_id = (select profile_id from caller)
      and membership.ended_at is null
    join public.profiles profile on profile.id = membership.profile_id and profile.status = 'active'
    where team.active and (
      (team.group_type = 'coach_team' and (select is_coach from caller) and target_workspace = 'coach')
      or (team.group_type = 'counselor_team' and (select is_counselor from caller) and target_workspace = 'counselor')
    )
  ),
  related_teams as (
    select distinct 'campus_lead'::text as relationship_type, lead.id as team_id
    from active_staff_teams staff
    join public.campuses campus on campus.id = staff.campus_id and campus.active
    join public.groups lead on lead.campus_id = campus.id and lead.group_type = 'campus_lead_team' and lead.active
    where exists (
      select 1 from public.group_members member
      join public.profiles profile on profile.id = member.profile_id and profile.status = 'active'
      join public.profile_roles role on role.profile_id = profile.id and role.role = 'campus_lead'
      join public.campus_lead_assignments scope on scope.profile_id = member.profile_id
        and scope.campus_id = campus.id and scope.ended_at is null
      where member.group_id = lead.id and member.ended_at is null
    )
    union
    select distinct 'counselor'::text, counselor.id
    from active_staff_teams coach
    join public.supervision_assignments supervision on supervision.coach_group_id = coach.id and supervision.ended_at is null
    join public.groups counselor on counselor.id = supervision.counselor_group_id
      and counselor.group_type = 'counselor_team' and counselor.active and counselor.campus_id = coach.campus_id
    where coach.group_type = 'coach_team' and target_workspace = 'coach'
    union
    select distinct 'coach'::text, coach.id
    from active_staff_teams counselor
    join public.supervision_assignments supervision on supervision.counselor_group_id = counselor.id and supervision.ended_at is null
    join public.groups coach on coach.id = supervision.coach_group_id
      and coach.group_type = 'coach_team' and coach.active and coach.campus_id = counselor.campus_id
    where counselor.group_type = 'counselor_team' and target_workspace = 'counselor'
  )
  select related.relationship_type, team.id, team.group_type, team.name, campus.name,
    coalesce(members.group_members, '[]'::jsonb),
    coalesce(invites.invitations, '[]'::jsonb)
  from related_teams related
  join public.groups team on team.id = related.team_id and team.active
  left join public.campuses campus on campus.id = team.campus_id
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'ended_at', null,
      'member_position', membership.member_position,
      'profile', jsonb_build_object('id', profile.id, 'first_name', profile.first_name, 'last_name', profile.last_name)
    ) order by membership.member_position nulls last, profile.id) as group_members
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = team.id and membership.ended_at is null
  ) members on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', invitation.id,
      'member_position', invitation.member_position,
      'first_name', invitation.first_name,
      'last_name', invitation.last_name,
      'status', invitation.status
    ) order by invitation.member_position nulls last, invitation.id) as invitations
    from public.invitations invitation
    where invitation.group_id = team.id and invitation.status = 'pending'
  ) invites on true
  where (select is_active from caller)
  order by related.relationship_type, team.name, team.id;
$$;

revoke all on function public.get_current_workspace_team_relationships(text) from public, anon;
grant execute on function public.get_current_workspace_team_relationships(text) to authenticated;
