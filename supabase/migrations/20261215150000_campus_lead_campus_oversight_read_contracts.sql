-- Narrow Campus Lead read contracts for campus-affiliated staff and oversight.
-- These projections do not grant direct table access to confidential content.

create or replace function public.get_campus_lead_team_directory(target_campus_id uuid)
returns table (
  team_id uuid,
  team_type text,
  campus_id uuid,
  team_name text,
  active_member_count integer,
  active_members jsonb,
  pending_invitations jsonb
)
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
  select team.id,
    team.group_type::text,
    team.campus_id,
    team.name,
    coalesce(member_rows.member_count, 0)::integer,
    coalesce(member_rows.members, '[]'::jsonb),
    coalesce(invite_rows.invitations, '[]'::jsonb)
  from public.groups team
  left join lateral (
    select count(distinct membership.profile_id)::integer as member_count,
      jsonb_agg(jsonb_build_object(
        'profile_id', profile.id,
        'first_name', profile.first_name,
        'last_name', profile.last_name,
        'email', profile.email,
        'phone', profile.phone,
        'photo_path', profile.photo_path,
        'account_status', profile.status::text,
        'onboarding_completed_at', profile.onboarding_completed_at
      ) order by profile.first_name, profile.last_name, profile.id) as members
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = team.id and membership.ended_at is null
  ) member_rows on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'invitation_id', invitation.id,
      'first_name', invitation.first_name,
      'last_name', invitation.last_name,
      'email', invitation.email,
      'status', invitation.status::text
    ) order by invitation.first_name, invitation.last_name, invitation.id) as invitations
    from public.invitations invitation
    where invitation.group_id = team.id and invitation.status = 'pending'
  ) invite_rows on true
  where team.campus_id = target_campus_id
    and team.group_type in ('coach_team', 'counselor_team')
    and team.active
  order by team.group_type, team.name, team.id;
end;
$$;

revoke all on function public.get_campus_lead_team_directory(uuid) from public, anon;
grant execute on function public.get_campus_lead_team_directory(uuid) to authenticated;
comment on function public.get_campus_lead_team_directory(uuid) is
  'Campus-scoped active Coach/Counselor team directory. Active members and pending invitations are separate collections so a seat is never double-counted; team/member/invitation data is returned only after server-side campus authorization.';

create or replace function public.get_campus_lead_oversight_projection(target_campus_id uuid)
returns table (
  counseling_case_id uuid,
  couple_group_id uuid,
  couple_name text,
  case_status text,
  ministry_stage text,
  other_outcome text,
  assigned_teams jsonb,
  session_progress text,
  meeting_status text,
  meeting_starts_at timestamptz,
  homework_completion jsonb,
  assessment_completion jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead', 'admin', 'super_admin']::public.app_role[])
    or not private.current_user_oversees_campus(target_campus_id) then
    raise exception 'Not authorized to view campus counseling oversight';
  end if;

  return query
  select counseling_case.id,
    couple.id,
    coalesce(nullif(names.couple_name, ''), couple.name),
    counseling_case.status::text,
    case
      when counseling_case.status = 'finished' then 'completed'
      when counseling_case.status = 'referred' then 'referred'
      when counseling_case.status = 'inactive' then 'closed_incomplete'
      when counseling_case.status in ('requested', 'assessment', 'interviewed') then 'intake'
      when counseling_case.status = 'matched' and not exists (
        select 1 from public.case_assignments active_care
        where active_care.counseling_case_id = counseling_case.id
          and active_care.assignment_type = 'counselor' and active_care.ended_at is null
      ) then 'awaiting_assignment'
      else 'counseling'
    end,
    case when counseling_case.status in ('finished', 'referred', 'inactive') then counseling_case.status::text else null end,
    coalesce(assignments.teams, '[]'::jsonb),
    case when current_session.actual_sequence is null then 'Initial Meeting'
      else format('Session %s of %s', current_session.actual_sequence, session_total.total)
    end,
    case when meeting.id is null then null when meeting.completed_at is null then 'scheduled' else 'completed' end,
    meeting.starts_at,
    coalesce(homework.summary, jsonb_build_object('assigned', false, 'submitted', 0, 'participants', 0)),
    coalesce(assessment.summary, jsonb_build_object('assigned', 0, 'submitted', 0))
  from public.counseling_cases counseling_case
  join public.groups couple on couple.id = counseling_case.couple_group_id and couple.group_type = 'couple'
  left join lateral (
    select string_agg(nullif(btrim(concat_ws(' ', profile.first_name, profile.last_name)), ''), ' & '
      order by case profile.gender when 'male' then 0 when 'female' then 1 else 2 end, profile.id) as couple_name
    from public.group_members membership join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple.id and membership.ended_at is null
  ) names on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'assignment_type', assignment.assignment_type::text,
      'team_id', team.id,
      'team_name', team.name,
      'members', coalesce(members.member_list, '[]'::jsonb)
    ) order by assignment.assignment_type) as teams
    from public.case_assignments assignment
    join public.groups team on team.id = assignment.assigned_group_id
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'profile_id', profile.id, 'first_name', profile.first_name, 'last_name', profile.last_name,
        'email', profile.email, 'phone', profile.phone, 'photo_path', profile.photo_path,
        'account_status', profile.status::text, 'onboarding_completed_at', profile.onboarding_completed_at
      ) order by profile.first_name, profile.last_name, profile.id) as member_list
      from public.group_members membership join public.profiles profile on profile.id = membership.profile_id
      where membership.group_id = team.id and membership.ended_at is null
    ) members on true
    where assignment.counseling_case_id = counseling_case.id and assignment.ended_at is null
  ) assignments on true
  left join lateral (
    select session.id, session.session_id, session.actual_sequence
    from public.case_sessions session
    where session.counseling_case_id = counseling_case.id and session.status = 'active'
    order by session.actual_sequence desc limit 1
  ) current_session on true
  cross join lateral (
    select greatest(count(*)::integer, 0) as total from public.sessions where status = 'published'
  ) session_total
  left join lateral (
    select candidate.id, candidate.starts_at, candidate.completed_at
    from public.case_session_meetings candidate
    where candidate.counseling_case_id = counseling_case.id
    order by (candidate.completed_at is null) desc, candidate.starts_at desc, candidate.id desc limit 1
  ) meeting on true
  left join lateral (
    select jsonb_build_object('assigned', count(progress.id) > 0,
      'submitted', count(*) filter (where progress.status in ('submitted', 'reviewed'))::integer,
      'participants', count(*)::integer) as summary
    from public.homework_assignments assignment
    join public.homework_assignment_revisions revision on revision.homework_assignment_id = assignment.id and revision.ended_at is null
    join public.homework_participant_progress progress on progress.assignment_revision_id = revision.id
    where assignment.counseling_case_id = counseling_case.id and assignment.unassigned_at is null
      and current_session.id is not null
      and revision.id = current_session.homework_assignment_revision_id
  ) homework on true
  left join lateral (
    select jsonb_build_object('assigned', count(distinct participant.id)::integer,
      'submitted', count(distinct participant.id) filter (where exists (
        select 1 from public.assessment_attempts attempt
        where attempt.participant_assignment_id = participant.id and attempt.status = 'submitted'
      ))::integer) as summary
    from public.assessment_case_schedules schedule
    join public.assessment_participant_assignments participant on participant.assessment_schedule_id = schedule.id
    where schedule.counseling_case_id = counseling_case.id
  ) assessment on true
  where counseling_case.campus_id = target_campus_id
    and couple.active
  order by couple.name, counseling_case.id;
end;
$$;

revoke all on function public.get_campus_lead_oversight_projection(uuid) from public, anon;
grant execute on function public.get_campus_lead_oversight_projection(uuid) to authenticated;
comment on function public.get_campus_lead_oversight_projection(uuid) is
  'Campus-authorized read-only Couple ministry/outcome/session projection. Excludes confidential notes, Homework answers, Assessment responses/results, and session materials.';
