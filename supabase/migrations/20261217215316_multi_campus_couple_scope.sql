-- A partner's current campus wins over an older invitation. Pending partners
-- contribute their invitation campus; Intake/group campus is a legacy fallback
-- only when neither partner has a current affiliation.
create or replace function private.couple_affiliated_campuses(target_group_id uuid)
returns table (campus_id uuid)
language sql stable security definer set search_path = '' as $$
  with primary_campuses as (
    select profile.campus_id
    from public.group_members member
    join public.profiles profile on profile.id = member.profile_id
    where member.group_id = target_group_id and member.ended_at is null
      and profile.campus_id is not null
    union
    select invitation.campus_id
    from public.invitations invitation
    where invitation.group_id = target_group_id
      and invitation.intended_role = 'couple'::public.app_role
      and invitation.status = 'pending'::public.invitation_status
      and not exists (
        select 1 from public.group_members member
        join public.profiles profile on profile.id = member.profile_id
        where member.group_id = target_group_id and member.ended_at is null
          and lower(profile.email) = invitation.email and profile.campus_id is not null
      )
  ), fallback_campuses as (
    select intake.campus_id
    from public.intake_requests intake
    where intake.invited_group_id = target_group_id and intake.campus_id is not null
    union
    select couple.campus_id from public.groups couple
    where couple.id = target_group_id and couple.group_type = 'couple'
      and couple.campus_id is not null
  )
  select distinct source.campus_id from (
    select campus_id from primary_campuses
    union all
    select campus_id from fallback_campuses
    where not exists (select 1 from primary_campuses)
  ) source
  join public.campuses campus on campus.id = source.campus_id and campus.active;
$$;
revoke all on function private.couple_affiliated_campuses(uuid) from public, anon, authenticated;

-- Batch display projection; return all Couple campuses only after checking
-- that the actor may see the Couple through at least one assigned campus.
create function public.get_authorized_couple_campuses(target_group_ids uuid[])
returns table (couple_group_id uuid, campus_id uuid, campus_name text)
language sql stable security definer set search_path = '' as $$
  select couple.id, campus.id, campus.name
  from public.groups couple
  cross join lateral private.couple_affiliated_campuses(couple.id) affiliation
  join public.campuses campus on campus.id = affiliation.campus_id
  where couple.id = any(target_group_ids)
    and couple.group_type = 'couple' and couple.active
    and auth.uid() is not null
    and (
      private.current_user_has_role(array['admin', 'super_admin']::public.app_role[])
      or (private.current_user_has_role(array['campus_lead']::public.app_role[])
        and exists (
          select 1 from private.couple_affiliated_campuses(couple.id) visible
          where private.current_user_oversees_campus(visible.campus_id)
        ))
    )
  order by couple.id, campus.name, campus.id;
$$;
revoke all on function public.get_authorized_couple_campuses(uuid[]) from public, anon;
grant execute on function public.get_authorized_couple_campuses(uuid[]) to authenticated;

-- A Lead who can see either partner must see both pending member cards. The
-- resend flag remains invitation-campus scoped and uses the existing guard.
create function public.get_campus_lead_couple_pending_invitations(target_group_id uuid)
returns table (invitation_id uuid, first_name text, last_name text, email text,
  campus_id uuid, last_delivery_succeeded_at timestamptz,
  delivery_error_category text, resend_eligible boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead']::public.app_role[])
    or not exists (
      select 1 from public.groups couple
      join private.couple_affiliated_campuses(couple.id) affiliation on true
      where couple.id = target_group_id and couple.group_type = 'couple' and couple.active
        and private.current_user_oversees_campus(affiliation.campus_id)
    ) then
    raise exception 'Not authorized to view Couple pending invitations';
  end if;
  return query
  select invitation.id, invitation.first_name, invitation.last_name, invitation.email,
    invitation.campus_id, invitation.last_delivery_succeeded_at,
    invitation.delivery_error_category,
    private.can_manage_campus_lead_invitation(invitation.id)
  from public.invitations invitation
  where invitation.group_id = target_group_id
    and invitation.intended_role = 'couple' and invitation.status = 'pending'
  order by invitation.first_name, invitation.last_name, invitation.id;
end;
$$;
revoke all on function public.get_campus_lead_couple_pending_invitations(uuid) from public, anon;
grant execute on function public.get_campus_lead_couple_pending_invitations(uuid) to authenticated;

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

create or replace function public.get_campus_lead_assignment_candidates(target_campus_id uuid)
returns table (
  couple_group_id uuid,
  group_name text,
  campus_id uuid,
  campus_name text,
  case_status text,
  assignment_eligible boolean,
  partners jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead']::public.app_role[])
    or not private.current_user_oversees_campus(target_campus_id)
    or not exists (
      select 1
      from public.groups lead_team
      join public.group_members lead_member
        on lead_member.group_id = lead_team.id
       and lead_member.profile_id = auth.uid()
       and lead_member.ended_at is null
      where lead_team.group_type = 'campus_lead_team'
        and lead_team.active
    ) then
    raise exception 'Not authorized to view Couple assignment candidates';
  end if;

  return query
  select
    couple.id,
    couple.name,
    campus.id,
    campus.name,
    counseling_case.status::text,
    true,
    ready_members.partners
  from public.groups couple
  join public.campuses campus on campus.id = target_campus_id and campus.active
  left join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple.id
  join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'firstName', profile.first_name,
        'lastName', profile.last_name,
        'gender', profile.gender
      ) order by member.joined_at, member.id
    ) as partners
    from public.group_members member
    join public.profiles profile on profile.id = member.profile_id
    where member.group_id = couple.id
      and member.ended_at is null
    having count(*) = 2
      and bool_and(
        profile.status = 'active'
        and profile.onboarding_completed_at is not null
        and nullif(btrim(profile.first_name), '') is not null
        and nullif(btrim(profile.last_name), '') is not null
        and nullif(btrim(profile.email), '') is not null
        and profile.campus_id is not null
        and nullif(btrim(profile.photo_path), '') is not null
        and (
          length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 10
          or (
            length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 11
            and left(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g'), 1) = '1'
          )
        )
      )
  ) ready_members on true
  where couple.group_type = 'couple'
    and couple.active
    and exists (select 1 from private.couple_affiliated_campuses(couple.id) affiliation where affiliation.campus_id = target_campus_id)
    and (
      counseling_case.id is null
      or not exists (
        select 1
        from public.case_assignments counselor_assignment
        where counselor_assignment.counseling_case_id = counseling_case.id
          and counselor_assignment.assignment_type = 'counselor'
          and counselor_assignment.ended_at is null
      )
    )
    and not exists (
      select 1
      from public.invitations invitation
      where invitation.group_id = couple.id
        and invitation.status = 'pending'
    )
  order by couple.name, couple.id;
end;
$$;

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
  join lateral (select campus_row.id, campus_row.name from private.couple_affiliated_campuses(couple.id) affiliation join public.campuses campus_row on campus_row.id = affiliation.campus_id where private.current_user_oversees_campus(affiliation.campus_id) order by campus_row.name limit 1) campus on true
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
      'campus_id', profile.campus_id,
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
    from public.get_campus_lead_oversight_projection_v2(campus.id) projection
    where projection.couple_group_id = couple.id
    limit 1
  ) oversight on true
  where couple.id = target_couple_group_id
    and couple.group_type = 'couple'::public.group_type
    and couple.active
    and private.current_user_has_role(array['campus_lead']::public.app_role[])
    and private.current_user_oversees_campus(campus.id);
end;
$$;

create or replace function public.assign_counseling_case_as_campus_lead(
  target_case_id uuid,
  target_group_id uuid,
  target_assignment_type public.case_assignment_type,
  reassignment_reason text default 'Reassigned by Campus Lead'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_campus uuid;
  own_team_id uuid;
  target_group_type public.group_type;
  new_assignment_id uuid;
begin
  if actor is null or not private.current_user_has_role(array['campus_lead']::public.app_role[]) then
    raise exception 'Only an active Campus Lead may use this assignment path';
  end if;

  perform 1 from public.counseling_cases counseling_case
  join public.groups couple on couple.id = counseling_case.couple_group_id
    and couple.group_type = 'couple' and couple.active
  where counseling_case.id = target_case_id
  for update of counseling_case;
  if not found then raise exception 'Counseling case is unavailable'; end if;

  if target_assignment_type = 'campus_lead' and target_group_id is null then
    select team.id into target_group_id from public.groups team
    join public.group_members membership on membership.group_id = team.id
      and membership.profile_id = actor and membership.ended_at is null
    where team.group_type = 'campus_lead_team' and team.active
    order by team.id limit 1;
  end if;
  select team.campus_id into target_campus from public.groups team
  join public.campuses campus on campus.id = team.campus_id and campus.active
  where team.id = target_group_id and team.active;
  if target_campus is null or not private.current_user_oversees_campus(target_campus)
    or not exists (
      select 1 from public.counseling_cases counseling_case
      join private.couple_affiliated_campuses(counseling_case.couple_group_id) affiliation
        on affiliation.campus_id = target_campus
      where counseling_case.id = target_case_id
    ) then
    raise exception 'Counseling case is outside the Campus Lead scope';
  end if;

  select team.id into own_team_id
  from public.groups team
  join public.group_members membership on membership.group_id = team.id
    and membership.profile_id = actor and membership.ended_at is null
  where team.group_type = 'campus_lead_team'
    and team.active;
  if own_team_id is null then
    raise exception 'Campus Lead team is not available';
  end if;

  if not exists (
    select 1 from public.counseling_cases counseling_case
    join public.group_members member on member.group_id = counseling_case.couple_group_id and member.ended_at is null
    join public.profiles profile on profile.id = member.profile_id
    where counseling_case.id = target_case_id
    group by counseling_case.id
    having count(distinct profile.id) = 2
      and bool_and(profile.status = 'active' and profile.onboarding_completed_at is not null
        and profile.campus_id is not null
        and nullif(btrim(profile.first_name), '') is not null
        and nullif(btrim(profile.last_name), '') is not null
        and nullif(btrim(profile.email), '') is not null
        and nullif(btrim(profile.photo_path), '') is not null
        and (length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 10
          or (length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 11
            and left(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g'), 1) = '1')))
  ) or exists (
    select 1 from public.counseling_cases counseling_case
    join public.invitations invitation on invitation.group_id = counseling_case.couple_group_id
      and invitation.status = 'pending'
    where counseling_case.id = target_case_id
  ) then
    raise exception 'Couple is not ready for counseling assignment';
  end if;

  if target_assignment_type = 'campus_lead' then
    if target_group_id is not null and target_group_id <> own_team_id then
      raise exception 'Campus Lead team assignment is not available';
    end if;
    target_group_id := own_team_id;
  elsif target_assignment_type <> 'counselor' then
    raise exception 'Unsupported assignment target';
  end if;

  select team.group_type into target_group_type
  from public.groups team
  where team.id = target_group_id and team.campus_id = target_campus and team.active;
  if target_group_type is null
    or target_group_type not in ('coach_team', 'counselor_team', 'campus_lead_team')
    or (target_group_type = 'campus_lead_team' and target_group_id <> own_team_id)
    or (target_assignment_type = 'campus_lead' and target_group_type <> 'campus_lead_team') then
    raise exception 'Choose an active eligible same-campus counseling team';
  end if;
  if not exists (
    select 1 from public.group_members member
    join public.profiles profile on profile.id = member.profile_id
    where member.group_id = target_group_id and member.ended_at is null
    group by member.group_id
    having count(distinct profile.id) = 2
      and bool_and(profile.status = 'active'
        and profile.campus_id is not null
        and nullif(btrim(profile.first_name), '') is not null
        and nullif(btrim(profile.last_name), '') is not null
        and nullif(btrim(profile.email), '') is not null
        and nullif(btrim(profile.photo_path), '') is not null
        and (length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 10
          or (length(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g')) = 11
            and left(regexp_replace(coalesce(profile.phone, ''), '[^0-9]', '', 'g'), 1) = '1')))
  ) or exists (
    select 1 from public.invitations invitation
    where invitation.group_id = target_group_id and invitation.status = 'pending'
  ) then
    raise exception 'Counseling team is not ready for assignment';
  end if;
  if exists (
    select 1 from public.case_assignments assignment
    where assignment.counseling_case_id = target_case_id
      and assignment.assignment_type in ('counselor', 'campus_lead')
      and assignment.assigned_group_id = target_group_id and assignment.ended_at is null
  ) then
    raise exception 'Couple is already assigned to this team';
  end if;

  update public.case_assignments
  set ended_at = now(), end_reason = coalesce(nullif(btrim(reassignment_reason), ''), 'Reassigned by Campus Lead')
  where counseling_case_id = target_case_id
    and assignment_type in ('counselor', 'campus_lead') and ended_at is null;
  insert into public.case_assignments (counseling_case_id, assigned_group_id, assignment_type, assigned_by)
  values (target_case_id, target_group_id, target_assignment_type, actor)
  returning id into new_assignment_id;
  update public.counseling_cases set status = 'matched'
  where id = target_case_id and status in ('requested', 'assessment', 'interviewed');
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (actor, 'case.assigned', 'counseling_case', target_case_id,
    jsonb_build_object('assignment_id', new_assignment_id, 'assignment_type', target_assignment_type, 'group_id', target_group_id));
  return new_assignment_id;
end;
$$;

create or replace function public.ensure_and_assign_counseling_case(target_couple_group_id uuid, target_group_id uuid, target_profile_id uuid, target_assignment_type public.case_assignment_type, reassignment_reason text default 'Reassigned by administrator')
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); target_case_id uuid; target_campus_id uuid; assignment_id uuid; is_admin boolean; is_campus_lead boolean;
begin
  is_admin := private.current_user_has_role(array['super_admin', 'admin']::public.app_role[]); is_campus_lead := private.current_user_has_role(array['campus_lead']::public.app_role[]);
  if actor is null or not (is_admin or is_campus_lead) then raise exception 'Only an Admin, Super Admin, or Campus Lead may assign counseling cases'; end if;
  select campus_id into target_campus_id from public.groups where id = target_couple_group_id and group_type = 'couple' and active for update;
  if target_campus_id is null then raise exception 'Choose an active Couple'; end if;
  if not exists (select 1 from public.group_members member join public.profiles profile on profile.id = member.profile_id where member.group_id = target_couple_group_id and member.ended_at is null and profile.status = 'active' and profile.onboarding_completed_at is not null group by member.group_id having count(*) = 2) or exists (select 1 from public.invitations where group_id = target_couple_group_id and status = 'pending') then raise exception 'Couple is not ready for counseling assignment'; end if;
  insert into public.counseling_cases (campus_id, couple_group_id, status, created_by) values (target_campus_id, target_couple_group_id, 'requested', actor) on conflict (couple_group_id) do update set updated_at = public.counseling_cases.updated_at returning id into target_case_id;
  if is_admin then
    if target_assignment_type = 'campus_lead' then assignment_id := public.assign_counseling_case_to_campus_lead(target_case_id, target_group_id, reassignment_reason); else assignment_id := public.assign_counseling_case(target_case_id, target_group_id, target_assignment_type, reassignment_reason); end if;
  else
    if not exists (select 1 from public.groups target_team join private.couple_affiliated_campuses(target_couple_group_id) affiliation on affiliation.campus_id = target_team.campus_id where target_team.id = target_group_id and private.current_user_oversees_campus(target_team.campus_id)) then raise exception 'Counseling case is outside the Campus Lead scope'; end if;
    assignment_id := public.assign_counseling_case_as_campus_lead(target_case_id, target_group_id, target_assignment_type, reassignment_reason);
  end if;
  return assignment_id;
end;
$$;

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
        and target_group.active and (target_group.campus_id=invitation.campus_id or (target_group.group_type='couple' and exists (select 1 from private.couple_affiliated_campuses(target_group.id) affiliation where affiliation.campus_id=invitation.campus_id)))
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
