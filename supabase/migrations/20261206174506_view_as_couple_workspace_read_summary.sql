-- Bounded Stage 3B.1 Couple Workspace read slice. This function never accepts
-- a subject, case, or workspace from the caller. It derives access from the
-- active database-verified View As context and returns only Couple-visible
-- overview fields for that subject. It is inert until the Stage 3A context RPC
-- exists and Stage 3C intentionally enables activation.

create function public.get_view_as_couple_workspace_summary()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  view_context jsonb := private.get_current_view_as_context();
  subject_id uuid;
  target_case public.counseling_cases%rowtype;
  target_case_and_name record;
  target_couple_name text;
  target_partners jsonb;
  current_session jsonb;
  next_meeting jsonb;
  homework_status text;
  target_homework_revision_id uuid;
  total_sessions bigint;
  case_count integer;
begin
  if actor_id is null
    or view_context is null
    or view_context->>'actorProfileId' is distinct from actor_id::text
    or view_context->>'workspace' is distinct from 'couple'
    or view_context->>'readOnly' is distinct from 'true' then
    return null;
  end if;

  begin
    subject_id := (view_context->>'subjectProfileId')::uuid;
  exception when invalid_text_representation then
    return null;
  end;

  if subject_id is null
    or subject_id = actor_id
    or not private.view_as_subject_holds_workspace(subject_id, 'couple') then
    return null;
  end if;

  select pg_catalog.count(*)::integer into case_count
  from public.group_members member_row
  join public.groups couple_group on couple_group.id = member_row.group_id
  join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple_group.id
  where member_row.profile_id = subject_id
    and member_row.ended_at is null
    and couple_group.group_type = 'couple'::public.group_type
    and couple_group.active
    and (select pg_catalog.count(*) from public.group_members active_member
      where active_member.group_id = couple_group.id and active_member.ended_at is null) = 2;

  -- Ambiguous/corrupt membership must fail closed rather than select an
  -- arbitrary Couple or case.
  if case_count <> 1 then return null; end if;

  select counseling_case as case_row, couple_group.name as couple_name
  into target_case_and_name
  from public.group_members member_row
  join public.groups couple_group on couple_group.id = member_row.group_id
  join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple_group.id
  where member_row.profile_id = subject_id
    and member_row.ended_at is null
    and couple_group.group_type = 'couple'::public.group_type
    and couple_group.active
    and (select pg_catalog.count(*) from public.group_members active_member
      where active_member.group_id = couple_group.id and active_member.ended_at is null) = 2;
  target_case := target_case_and_name.case_row;
  target_couple_name := target_case_and_name.couple_name;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', profile.id,
        'firstName', coalesce(nullif(pg_catalog.btrim(profile.first_name), ''), 'Partner'),
        'lastName', coalesce(nullif(pg_catalog.btrim(profile.last_name), ''), '')
      ) order by member_row.joined_at, profile.id
    ), '[]'::jsonb
  ) into target_partners
  from public.group_members member_row
  join public.profiles profile on profile.id = member_row.profile_id
  where member_row.group_id = target_case.couple_group_id
    and member_row.ended_at is null;

  select pg_catalog.count(*) into total_sessions
  from public.sessions session_row
  where session_row.status = 'published'::public.session_status;

  select pg_catalog.jsonb_build_object(
    'id', case_session.session_id,
    'caseSessionId', case_session.id,
    'number', case_session.template_sequence_number,
    'actualSequence', case_session.actual_sequence,
    'title', case_session.title
  ), case_session.homework_assignment_revision_id into current_session, target_homework_revision_id
  from public.case_sessions case_session
  where case_session.counseling_case_id = target_case.id
    and case_session.status = 'active'::public.case_session_status;

  if current_session is not null then
    select pg_catalog.jsonb_build_object('startsAt', meeting.starts_at, 'location', meeting.location)
    into next_meeting
    from public.case_session_meetings meeting
    where meeting.counseling_case_id = target_case.id
      and meeting.case_session_id = (current_session->>'caseSessionId')::uuid
      and meeting.completed_at is null
    order by meeting.created_at desc, meeting.id
    limit 1;
  end if;

  if next_meeting is null then
    select pg_catalog.jsonb_build_object('startsAt', meeting.starts_at, 'location', meeting.location)
    into next_meeting
    from public.case_session_meetings meeting
    where meeting.counseling_case_id = target_case.id
      and meeting.session_id is null
      and meeting.completed_at is null
    order by meeting.created_at desc, meeting.id
    limit 1;
  end if;

  if current_session is not null then
    select progress.status::text into homework_status
    from public.case_sessions case_session
    join public.homework_participant_progress progress
      on progress.assignment_revision_id = case_session.homework_assignment_revision_id
    where case_session.id = (current_session->>'caseSessionId')::uuid
      and progress.profile_id = subject_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'caseId', target_case.id,
    'coupleName', target_couple_name,
    'partners', target_partners,
    'status', target_case.status::text,
    'completed', target_case.status = 'finished'::public.case_status,
    'totalSessions', total_sessions,
    'currentSession', current_session,
    'nextMeeting', next_meeting,
    'homeworkRequired', target_homework_revision_id is not null,
    'homework', case when homework_status is null then null
      else pg_catalog.jsonb_build_object('status', homework_status) end
  );
end;
$$;

revoke all on function public.get_view_as_couple_workspace_summary() from public, anon, service_role;
grant execute on function public.get_view_as_couple_workspace_summary() to authenticated;

comment on function public.get_view_as_couple_workspace_summary() is
  'Read-only, subject-scoped Couple Workspace overview for a database-verified View As session. Accepts no client-selected identity or record identifiers; returns no assessment results, Homework answers, emails, phone numbers, Counselor Material, or signed resource URLs.';
