-- Narrow read-only Couple detail for Campus Leads. This does not grant access
-- to full Case, Session, Homework, Assessment, or confidential materials.
create or replace function public.get_campus_lead_couple_detail(target_couple_group_id uuid)
returns table (
  couple_group_id uuid,
  couple_name text,
  campus_id uuid,
  campus_name text,
  group_updated_at timestamptz,
  counseling_case_id uuid,
  case_status text,
  partners jsonb,
  counselor jsonb,
  session_progress text,
  current_session_id uuid,
  homework_completion jsonb,
  assessment_completion jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authorized to view Couple detail';
  end if;

  return query
  select couple.id,
    coalesce(nullif(btrim(concat_ws(' & ', partner_names.partner_names)), ''), couple.name),
    campus.id,
    campus.name,
    couple.updated_at,
    counseling_case.id,
    counseling_case.status::text,
    coalesce(partners.partner_rows, '[]'::jsonb),
    assignments.counselor_row,
    oversight.session_progress,
    oversight.current_session_id,
    oversight.homework_completion,
    oversight.assessment_completion
  from public.groups couple
  join public.campuses campus on campus.id = couple.campus_id and campus.active
  left join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple.id
  left join lateral (
    select string_agg(nullif(btrim(concat_ws(' ', profile.first_name, profile.last_name)), ''), ' & '
      order by case profile.gender when 'male' then 0 when 'female' then 1 else 2 end, profile.id) as partner_names
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple.id and membership.ended_at is null
  ) partner_names on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', profile.id, 'first_name', profile.first_name, 'last_name', profile.last_name,
      'gender', profile.gender::text, 'email', profile.email, 'phone', profile.phone,
      'photo_path', profile.photo_path, 'account_status', profile.status::text,
      'onboarding_completed_at', profile.onboarding_completed_at
    ) order by case profile.gender when 'male' then 0 when 'female' then 1 else 2 end, profile.id) as partner_rows
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple.id and membership.ended_at is null
  ) partners on true
  left join lateral (
    select jsonb_build_object('assignment_type', assignment.assignment_type::text,
      'team_id', team.id, 'team_name', coalesce(team.name, profile.first_name || ' ' || profile.last_name),
      'members', coalesce(team_members.member_rows, '[]'::jsonb)) as counselor_row
    from public.case_assignments assignment
    left join public.groups team on team.id = assignment.assigned_group_id
    left join public.profiles profile on profile.id = assignment.assigned_profile_id
    left join lateral (
      select jsonb_agg(jsonb_build_object('id', member_profile.id,
        'first_name', member_profile.first_name, 'last_name', member_profile.last_name,
        'email', member_profile.email, 'phone', member_profile.phone,
        'photo_path', member_profile.photo_path) order by member_profile.id) as member_rows
      from public.group_members member
      join public.profiles member_profile on member_profile.id = member.profile_id
      where member.group_id = team.id and member.ended_at is null
    ) team_members on true
    where assignment.counseling_case_id = counseling_case.id
      and assignment.assignment_type = 'counselor'::public.case_assignment_type
      and assignment.ended_at is null
    order by assignment.started_at desc
    limit 1
  ) assignments on true
  left join lateral (
    select projection.session_progress, projection.current_session_id,
      projection.homework_completion, projection.assessment_completion
    from public.get_campus_lead_oversight_projection_v2(couple.campus_id) projection
    where projection.couple_group_id = couple.id
    limit 1
  ) oversight on true
  where couple.id = target_couple_group_id
    and couple.group_type = 'couple'::public.group_type
    and couple.active
    and private.current_user_has_role(array['campus_lead']::public.app_role[])
    and private.current_user_oversees_campus(couple.campus_id);
end;
$$;

revoke all on function public.get_campus_lead_couple_detail(uuid) from public, anon;
grant execute on function public.get_campus_lead_couple_detail(uuid) to authenticated;
comment on function public.get_campus_lead_couple_detail(uuid) is
  'Returns identity and aggregate progress fields for one active Couple in a campus overseen by the authenticated Campus Lead; excludes confidential Case, Session, Homework, and Assessment content.';
