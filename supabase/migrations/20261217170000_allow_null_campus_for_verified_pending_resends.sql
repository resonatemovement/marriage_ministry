-- Permit a pre-acceptance Auth bootstrap profile to have no campus only when
-- the pending invitation, Auth email, intended role, and active team all agree.
create or replace function private.can_manage_campus_lead_invitation(target_invitation_id uuid)
returns boolean language sql stable security definer
set search_path = public, private, auth
as $$
  select auth.uid() is not null
    and private.current_user_has_role(array['campus_lead']::public.app_role[])
    and exists (
      select 1 from public.invitations invitation
      join public.groups target_group on target_group.id=invitation.group_id
      join public.campuses campus on campus.id=invitation.campus_id and campus.active
      where invitation.id=target_invitation_id and invitation.status='pending'
        and invitation.intended_role in ('couple','coach','counselor')
        and target_group.active and target_group.campus_id=invitation.campus_id
        and target_group.group_type::text=case invitation.intended_role
          when 'couple' then 'couple' when 'coach' then 'coach_team' when 'counselor' then 'counselor_team' end
        and private.current_user_oversees_campus(invitation.campus_id)
        and (invitation.auth_user_id is null or (
          exists(select 1 from auth.users target_auth where target_auth.id=invitation.auth_user_id and lower(target_auth.email)=lower(invitation.email))
          and not exists(select 1 from public.profiles target_profile where target_profile.id=invitation.auth_user_id
            and (target_profile.status<>'invited' or lower(target_profile.email)<>lower(invitation.email)
              or (target_profile.campus_id is not null and target_profile.campus_id<>invitation.campus_id)))
          and not exists(select 1 from public.profile_roles target_role where target_role.profile_id=invitation.auth_user_id and target_role.role::text<>invitation.intended_role::text)
          and not exists(select 1 from public.group_members target_member where target_member.profile_id=invitation.auth_user_id and target_member.ended_at is null and target_member.group_id<>invitation.group_id)
          and (select count(*) from public.group_members target_member where target_member.profile_id=invitation.auth_user_id and target_member.ended_at is null)<=1
        ))
    );
$$;
revoke all on function private.can_manage_campus_lead_invitation(uuid) from public, anon;
