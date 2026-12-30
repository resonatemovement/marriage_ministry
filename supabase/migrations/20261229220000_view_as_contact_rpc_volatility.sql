-- Reclassify the existing View As contact RPC as VOLATILE. Its validated
-- private context refreshes the current session under row lock, so STABLE would
-- force PostgREST into a read-only transaction and fail with SQLSTATE 25006.
-- Authorization, projection, and grants are otherwise unchanged.
create or replace function public.get_view_as_counseling_contact_group(
  target_case_id uuid,
  target_group_id uuid
)
returns table (
  group_id uuid,
  group_name text,
  group_type text,
  assignment_type text,
  campus_name text,
  member_id uuid,
  member_position integer,
  first_name text,
  last_name text,
  email text,
  phone text,
  photo_path text,
  profile_status text,
  onboarding_completed_at timestamptz,
  roles text[],
  gender text,
  case_status text
)
language sql
volatile
security definer
set search_path = ''
as $$
  with view_context as (
    select private.get_current_view_as_context() as context
  ), target as (
    select (view_context.context ->> 'subjectProfileId')::uuid as profile_id,
      view_context.context ->> 'workspace' as workspace
    from view_context
    where view_context.context is not null
      and (view_context.context ->> 'actorProfileId')::uuid = (select auth.uid())
      and view_context.context ->> 'workspace' in ('campus_lead', 'coach', 'counselor')
  ), authorized_case as (
    select counseling_case.couple_group_id, counseling_case.status::text as case_status
    from public.counseling_cases counseling_case
    cross join target
    where counseling_case.id = target_case_id
      and exists (
        select 1
        from public.profiles subject_profile
        join public.profile_roles subject_role on subject_role.profile_id = subject_profile.id
        join public.group_members subject_membership
          on subject_membership.profile_id = subject_profile.id
         and subject_membership.ended_at is null
        join public.groups subject_team
          on subject_team.id = subject_membership.group_id
         and subject_team.active
        join public.case_assignments assignment
          on assignment.assigned_group_id = subject_team.id
         and assignment.counseling_case_id = counseling_case.id
         and assignment.assignment_type = 'counselor'
         and assignment.ended_at is null
        where subject_profile.id = target.profile_id
          and subject_profile.status = 'active'
          and subject_role.role::text = target.workspace
          and subject_team.group_type::text = case target.workspace
            when 'campus_lead' then 'campus_lead_team'
            when 'coach' then 'coach_team'
            when 'counselor' then 'counselor_team'
          end
          and not exists (
            select 1 from public.profile_roles privileged_role
            where privileged_role.profile_id = subject_profile.id
              and privileged_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
          )
      )
  ), permitted_group as (
    select authorized_case.*
    from authorized_case
    where target_group_id = authorized_case.couple_group_id
  )
  select contact_group.id,
    contact_group.name,
    contact_group.group_type::text,
    'couple',
    campus.name,
    profile.id,
    membership.member_position,
    profile.first_name,
    profile.last_name,
    profile.email,
    profile.phone,
    profile.photo_path,
    profile.status::text,
    profile.onboarding_completed_at,
    coalesce((
      select array_agg(profile_role.role::text order by profile_role.role::text)
      from public.profile_roles profile_role
      where profile_role.profile_id = profile.id
    ), array[]::text[]),
    profile.gender,
    permitted_group.case_status
  from permitted_group
  join public.groups contact_group on contact_group.id = target_group_id and contact_group.active
  left join public.campuses campus on campus.id = contact_group.campus_id
  join public.group_members membership on membership.group_id = contact_group.id and membership.ended_at is null
  join public.profiles profile on profile.id = membership.profile_id
  order by membership.member_position nulls last, profile.first_name, profile.last_name, profile.id;
$$;

revoke all on function public.get_view_as_counseling_contact_group(uuid, uuid) from public, anon, service_role;
grant execute on function public.get_view_as_counseling_contact_group(uuid, uuid) to authenticated;
