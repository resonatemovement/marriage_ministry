-- Keep existing authorized oversight projections, selecting only the nearest eligible future meeting.
-- Eligibility matches features/counseling-sessions/meeting-selection.ts:
-- future start, incomplete, and not cancelled.
create or replace function public.get_counseling_oversight_progress(target_team_id uuid)
returns table (
  team_id uuid,
  team_name text,
  counseling_case_id uuid,
  couple_group_id uuid,
  couple_name text,
  case_status text,
  session_progress text,
  next_meeting_at timestamptz,
  homework_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select auth.uid() as profile_id,
      private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]) as is_admin,
      private.current_user_has_role(array['coach']::public.app_role[]) as is_coach,
      private.current_user_has_role(array['campus_lead']::public.app_role[]) as is_campus_lead
  ),
  active_coach_teams as (
    select team.id
    from public.groups team
    join public.group_members member on member.group_id = team.id
      and member.profile_id = (select profile_id from caller) and member.ended_at is null
    where team.group_type = 'coach_team' and team.active and (select is_coach from caller)
  ),
  active_campus_lead_teams as (
    select team.id
    from public.groups team
    join public.group_members member on member.group_id = team.id
      and member.profile_id = (select profile_id from caller) and member.ended_at is null
    where team.group_type = 'campus_lead_team' and team.active and (select is_campus_lead from caller)
  ),
  campus_lead_campuses as (
    select distinct assignment.campus_id
    from public.campus_lead_assignments assignment
    join public.campuses campus on campus.id = assignment.campus_id and campus.active
    where assignment.profile_id = (select profile_id from caller)
      and assignment.ended_at is null and (select is_campus_lead from caller)
      and private.current_user_oversees_campus(assignment.campus_id)
  ),
  campus_staff_teams as (
    select team.id
    from public.groups team
    join campus_lead_campuses campus on campus.campus_id = team.campus_id
    where team.group_type in ('coach_team', 'counselor_team') and team.active
  ),
  coach_counselor_teams as (
    select supervision.counselor_group_id as id
    from public.supervision_assignments supervision
    join active_coach_teams coach on coach.id = supervision.coach_group_id
    join public.groups counselor on counselor.id = supervision.counselor_group_id
      and counselor.group_type = 'counselor_team' and counselor.active
    where supervision.ended_at is null
  ),
  allowed_teams as (
    select id from active_coach_teams
    union select id from coach_counselor_teams
    union select id from active_campus_lead_teams
    union select id from campus_staff_teams
    union
    select team.id from public.groups team
    where (select is_admin from caller)
      and team.group_type in ('campus_lead_team', 'coach_team', 'counselor_team') and team.active
  ),
  permitted_team as (
    select team.id, team.name from public.groups team
    where team.id = target_team_id and team.active
      and exists (select 1 from allowed_teams allowed where allowed.id = team.id)
  )
  select team.id,
    team.name,
    counseling_case.id,
    couple.id,
    coalesce(nullif(names.couple_name, ''), couple.name),
    counseling_case.status::text,
    case when active_session.actual_sequence is null then 'Initial Meeting'
      else format('Session %s of %s', active_session.actual_sequence, session_total.total)
    end,
    next_meeting.starts_at,
    case when active_session.id is null or active_session.homework_assignment_revision_id is null then 'Not assigned'
      when private.case_session_homework_complete(counseling_case.id, active_session.session_id) then 'Complete'
      else 'In progress'
    end
  from permitted_team team
  join public.case_assignments assignment on assignment.assigned_group_id = team.id
    and assignment.assignment_type = 'counselor' and assignment.ended_at is null
  join public.counseling_cases counseling_case on counseling_case.id = assignment.counseling_case_id
  join public.groups couple on couple.id = counseling_case.couple_group_id and couple.group_type = 'couple'
  left join lateral (
    select string_agg(nullif(btrim(concat_ws(' ', profile.first_name, profile.last_name)), ''), ' & '
      order by case profile.gender when 'male' then 0 when 'female' then 1 else 2 end, profile.id) as couple_name
    from public.group_members membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.group_id = couple.id and membership.ended_at is null
  ) names on true
  left join lateral (
    select session.id, session.session_id, session.actual_sequence, session.homework_assignment_revision_id
    from public.case_sessions session
    where session.counseling_case_id = counseling_case.id and session.status = 'active'
    order by session.actual_sequence desc limit 1
  ) active_session on true
  cross join lateral (
    select greatest(count(*)::integer, 0) as total
    from public.sessions template where template.status = 'published'
  ) session_total
  left join lateral (
    select meeting.starts_at from public.case_session_meetings meeting
    where meeting.counseling_case_id = counseling_case.id
      and meeting.completed_at is null and meeting.cancelled_at is null and meeting.starts_at >= now()
    order by meeting.starts_at, meeting.id limit 1
  ) next_meeting on true
  order by couple_name, counseling_case.id;
$$;

revoke all on function public.get_counseling_oversight_progress(uuid) from public, anon;
grant execute on function public.get_counseling_oversight_progress(uuid) to authenticated;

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
      and exists (select 1 from private.couple_affiliated_campuses(couple.id) affiliation where affiliation.campus_id = target_campus_id)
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
        'account_status', profile.status::text, 'onboarding_completed_at', profile.onboarding_completed_at,
        'member_position', membership.member_position
      ) order by membership.member_position nulls last, profile.id) as member_list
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
      and candidate.starts_at >= now()
      and candidate.completed_at is null
      and candidate.cancelled_at is null
    order by candidate.starts_at, candidate.id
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
