-- Full read-only team profiles for the exact Coach/Counselor relationships
-- already authorized by get_current_workspace_team_relationships().
-- Campus Lead, supervised Counselor, and Couple detail use existing routes.
-- Invitation credentials and tokens are intentionally excluded.
create or replace function public.get_current_workspace_team_relationship_profile(
  target_workspace text,
  target_team_id uuid
)
returns table (
  relationship_type text,
  team_id uuid,
  group_type public.group_type,
  team_name text,
  campus_id uuid,
  campus_name text,
  updated_at timestamptz,
  members jsonb,
  invitations jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select relationship.relationship_type, team.id, team.group_type, team.name,
    team.campus_id, campus.name, team.updated_at,
    coalesce(members.member_rows, '[]'::jsonb),
    coalesce(invites.invitation_rows, '[]'::jsonb)
  from public.get_current_workspace_team_relationships(target_workspace) relationship
  join public.groups team on team.id = relationship.team_id and team.active
  left join public.campuses campus on campus.id = team.campus_id
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', profile.id,
      'member_position', membership.member_position,
      'first_name', profile.first_name,
      'last_name', profile.last_name,
      'gender', profile.gender,
      'email', profile.email,
      'phone', profile.phone,
      'photo_path', profile.photo_path,
      'campus_id', profile.campus_id,
      'status', profile.status,
      'onboarding_completed_at', profile.onboarding_completed_at
    ) order by membership.member_position nulls last, profile.id) as member_rows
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
      'gender', invitation.gender,
      'email', invitation.email,
      'phone', invitation.phone,
      'status', invitation.status
    ) order by invitation.member_position nulls last, invitation.id) as invitation_rows
    from public.invitations invitation
    where invitation.group_id = team.id and invitation.status = 'pending'
  ) invites on true
  where relationship.team_id = target_team_id
    and ((target_workspace = 'coach' and relationship.relationship_type in ('campus_lead', 'counselor'))
      or (target_workspace = 'counselor' and relationship.relationship_type in ('campus_lead', 'coach')))
  limit 1;
$$;

revoke all on function public.get_current_workspace_team_relationship_profile(text, uuid) from public, anon;
grant execute on function public.get_current_workspace_team_relationship_profile(text, uuid) to authenticated;
