-- Add Admin-parity Couple ministry classification and canonical active Session IDs
-- without replacing the already verified projection RPC during rollout.
create or replace function public.get_campus_lead_oversight_projection_v2(target_campus_id uuid)
returns table (
  counseling_case_id uuid,
  couple_group_id uuid,
  couple_name text,
  case_status text,
  ministry_stage text,
  other_outcome text,
  assigned_teams jsonb,
  session_progress text,
  current_session_id uuid,
  current_session_is_published boolean,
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
  with scoped_couples as (
    select couple.id,
      counseling_case.id as case_id,
      counseling_case.status::text as case_status,
      exists (
        select 1 from public.case_assignments assignment
        where assignment.counseling_case_id = counseling_case.id
          and assignment.assignment_type = 'counselor'::public.case_assignment_type
          and assignment.ended_at is null
      ) as has_counselor,
      (count(distinct member.profile_id) filter (where member.ended_at is null))::integer as member_count,
      (count(distinct member.profile_id) filter (where member.ended_at is null and profile.onboarding_completed_at is not null))::integer as completed_member_count,
      (count(distinct invitation.id) filter (
        where invitation.intended_role = 'couple'::public.app_role
          and invitation.status in ('pending'::public.invitation_status, 'accepted'::public.invitation_status)
      ))::integer as couple_invitation_count
    from public.groups couple
    left join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple.id
    left join public.group_members member on member.group_id = couple.id and member.ended_at is null
    left join public.profiles profile on profile.id = member.profile_id
    left join public.invitations invitation on invitation.group_id = couple.id
    where couple.group_type = 'couple'::public.group_type
      and couple.active
      and couple.campus_id = target_campus_id
    group by couple.id, counseling_case.id, counseling_case.status
  ), classified_couples as (
    select couple.*,
      case
        when couple.case_status = 'finished' then 'completed'
        when couple.case_status = 'referred' then 'referred'
        when couple.case_status = 'inactive' then 'closed_incomplete'
        when couple.case_id is not null and couple.member_count < 2 and couple.couple_invitation_count = 2 then null
        when couple.member_count = 2 and couple.completed_member_count < 2 and couple.case_id is null then 'onboarding'
        when couple.member_count < 2 and couple.couple_invitation_count = 2 and couple.case_id is null then 'onboarding'
        when couple.case_id is not null and couple.member_count = 2 and couple.completed_member_count < 2 then null
        when couple.case_id is null and couple.member_count = 2 and couple.completed_member_count = 2 then 'awaiting_assignment'
        when couple.case_id is null and couple.member_count < 2 and couple.couple_invitation_count = 2 then 'onboarding'
        when couple.case_id is not null and not couple.has_counselor and couple.member_count = 2 and couple.completed_member_count = 2 then 'awaiting_assignment'
        when couple.case_id is not null and couple.has_counselor and couple.case_status in ('matched', 'active', 'pending_final') then 'counseling'
        else null
      end as stage
    from scoped_couples couple
  ), current_case_sessions as (
    select distinct on (case_session.counseling_case_id)
      case_session.counseling_case_id,
      case_session.session_id,
      case_session.actual_sequence,
      case_session.homework_assignment_revision_id
    from public.case_sessions case_session
    where case_session.status = 'active'
    order by case_session.counseling_case_id, case_session.actual_sequence desc
  ), published_session_total as (
    select count(*)::integer as total
    from public.sessions session_template
    where session_template.status = 'published'
  )
  select couple.case_id,
    couple.id,
    coalesce(nullif(member_names.couple_name, ''), nullif(invitation_names.couple_name, ''), group_row.name),
    couple.case_status,
    couple.stage,
    case when couple.case_status in ('finished', 'referred', 'inactive') then couple.case_status else null end,
    coalesce(assignments.teams, '[]'::jsonb),
    case when current_session.session_id is null then 'Initial Meeting'
      else format('Session %s of %s', current_session.actual_sequence, session_total.total)
    end,
    current_session.session_id,
    published_session.id is not null,
    case when meeting.id is null then null when meeting.completed_at is null then 'scheduled' else 'completed' end,
    meeting.starts_at,
    coalesce(homework.summary, jsonb_build_object('assigned', false, 'submitted', 0, 'participants', 0)),
    coalesce(assessment.summary, jsonb_build_object('assigned', 0, 'submitted', 0))
  from classified_couples couple
  join public.groups group_row on group_row.id = couple.id and group_row.active
  left join lateral (
    select string_agg(nullif(btrim(concat_ws(' ', profile.first_name, profile.last_name)), ''), ' & '
      order by case profile.gender when 'male' then 0 when 'female' then 1 else 2 end, profile.id) as couple_name
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple.id and membership.ended_at is null
  ) member_names on true
  left join lateral (
    select string_agg(nullif(btrim(concat_ws(' ', invitation.first_name, invitation.last_name)), ''), ' & '
      order by invitation.email, invitation.id) as couple_name
    from public.invitations invitation
    where invitation.group_id = couple.id
      and invitation.intended_role = 'couple'::public.app_role
      and invitation.status in ('pending'::public.invitation_status, 'accepted'::public.invitation_status)
  ) invitation_names on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'assignment_type', assignment.assignment_type::text,
      'team_id', team.id,
      'profile_id', assigned_profile.id,
      'team_name', coalesce(team.name, nullif(btrim(concat_ws(' ', assigned_profile.first_name, assigned_profile.last_name)), '')),
      'members', coalesce(members.member_list, case when assigned_profile.id is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
        'profile_id', assigned_profile.id, 'first_name', assigned_profile.first_name, 'last_name', assigned_profile.last_name,
        'email', assigned_profile.email, 'phone', assigned_profile.phone, 'photo_path', assigned_profile.photo_path,
        'account_status', assigned_profile.status::text, 'onboarding_completed_at', assigned_profile.onboarding_completed_at
      )) end)
    ) order by assignment.assignment_type) as teams
    from public.case_assignments assignment
    left join public.groups team on team.id = assignment.assigned_group_id
    left join public.profiles assigned_profile on assigned_profile.id = assignment.assigned_profile_id
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'profile_id', profile.id, 'first_name', profile.first_name, 'last_name', profile.last_name,
        'email', profile.email, 'phone', profile.phone, 'photo_path', profile.photo_path,
        'account_status', profile.status::text, 'onboarding_completed_at', profile.onboarding_completed_at
      ) order by profile.first_name, profile.last_name, profile.id) as member_list
      from public.group_members membership
      join public.profiles profile on profile.id = membership.profile_id
      where membership.group_id = team.id and membership.ended_at is null
    ) members on true
    where assignment.counseling_case_id = couple.case_id
      and assignment.ended_at is null
      and (team.id is not null or assigned_profile.id is not null)
  ) assignments on true
  left join current_case_sessions current_session on current_session.counseling_case_id = couple.case_id
  left join public.sessions published_session on published_session.id = current_session.session_id and published_session.status = 'published'
  cross join published_session_total session_total
  left join lateral (
    select candidate.id, candidate.starts_at, candidate.completed_at
    from public.case_session_meetings candidate
    where candidate.counseling_case_id = couple.case_id
    order by (candidate.completed_at is null) desc, candidate.starts_at desc, candidate.id desc
    limit 1
  ) meeting on true
  left join lateral (
    select jsonb_build_object('assigned', current_session.homework_assignment_revision_id is not null,
      'submitted', count(*) filter (where progress.status in ('submitted', 'reviewed'))::integer,
      'participants', count(*)::integer) as summary
    from public.homework_assignments assignment
    join public.homework_assignment_revisions revision on revision.homework_assignment_id = assignment.id and revision.ended_at is null
    join public.homework_participant_progress progress on progress.assignment_revision_id = revision.id
    where assignment.counseling_case_id = couple.case_id
      and assignment.unassigned_at is null
      and current_session.counseling_case_id is not null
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
    where schedule.counseling_case_id = couple.case_id
  ) assessment on true
  order by group_row.name, couple.id;
end;
$$;

revoke all on function public.get_campus_lead_oversight_projection_v2(uuid) from public, anon;
grant execute on function public.get_campus_lead_oversight_projection_v2(uuid) to authenticated;
comment on function public.get_campus_lead_oversight_projection_v2(uuid) is
  'Admin-parity, campus-authorized read-only Couple projection with eligible pre-Case onboarding rows and canonical active Session template IDs. Excludes confidential notes, Homework answers, Assessment responses/results, and session materials.';
