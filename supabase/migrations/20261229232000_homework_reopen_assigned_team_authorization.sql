-- Permit active members of the assigned Counselor-of-record team to reopen
-- submitted Homework, regardless of the team's operational role. Keep the
-- decision case-scoped and deny writes from active View As sessions.
create or replace function private.current_user_can_reopen_homework_case(target_case_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and not exists (
      select 1
      from private.super_admin_view_sessions view_session
      where view_session.actor_profile_id = (select auth.uid())
        and view_session.actor_auth_session_id::text = nullif((select auth.jwt() ->> 'session_id'), '')
        and view_session.status = 'active'
    )
    and not exists (
      select 1
      from public.counseling_cases counseling_case
      join public.group_members couple_membership
        on couple_membership.group_id = counseling_case.couple_group_id
       and couple_membership.profile_id = (select auth.uid())
       and couple_membership.ended_at is null
      where counseling_case.id = target_case_id
    )
    and (
      private.current_user_has_role(array['admin', 'super_admin']::public.app_role[])
      or exists (
        select 1
        from public.case_assignments assignment
        join public.groups assigned_team
          on assigned_team.id = assignment.assigned_group_id
         and assigned_team.active
         and assigned_team.group_type in ('campus_lead_team', 'coach_team', 'counselor_team')
        join public.group_members team_membership
          on team_membership.group_id = assigned_team.id
         and team_membership.profile_id = (select auth.uid())
         and team_membership.ended_at is null
        where assignment.counseling_case_id = target_case_id
          and assignment.assignment_type = 'counselor'
          and assignment.ended_at is null
          and (
            (assigned_team.group_type = 'campus_lead_team' and private.current_user_has_role(array['campus_lead']::public.app_role[]))
            or (assigned_team.group_type = 'coach_team' and private.current_user_has_role(array['coach']::public.app_role[]))
            or (assigned_team.group_type = 'counselor_team' and private.current_user_has_role(array['counselor']::public.app_role[]))
          )
      )
    );
$$;

-- Keep the helper private; public RPCs continue to use it as the authorization
-- boundary and retain their existing grants and eligibility checks.
revoke all on function private.current_user_can_reopen_homework_case(uuid) from public, anon, authenticated;
