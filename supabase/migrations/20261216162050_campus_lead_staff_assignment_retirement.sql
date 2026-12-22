-- Retire manual Campus Lead-to-staff links while preserving every relationship row.
-- The Campus Lead campus affiliation is now the source of oversight scope.

drop trigger if exists reject_retired_campus_lead_counselor_assignment_before_write
  on public.campus_lead_counselor_assignments;

update public.campus_lead_coach_assignments
set ended_at = coalesce(ended_at, clock_timestamp())
where ended_at is null;

update public.campus_lead_counselor_assignments
set ended_at = coalesce(ended_at, clock_timestamp())
where ended_at is null;

create or replace function private.prevent_retired_campus_lead_staff_assignment_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    raise exception 'Manual Campus Lead staff assignments are retired';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Retired Campus Lead staff assignment history cannot be deleted';
  end if;

  if (to_jsonb(new) - 'ended_at') is distinct from (to_jsonb(old) - 'ended_at')
    or old.ended_at is not null
    or new.ended_at is null then
    raise exception 'Retired Campus Lead staff assignment history is immutable';
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_retired_campus_lead_staff_assignment_write() from public, anon, authenticated, service_role;

drop trigger if exists prevent_retired_campus_lead_staff_assignment_write
  on public.campus_lead_coach_assignments;
create trigger prevent_retired_campus_lead_staff_assignment_write
before insert or update or delete on public.campus_lead_coach_assignments
for each row execute function private.prevent_retired_campus_lead_staff_assignment_write();

drop trigger if exists prevent_retired_campus_lead_staff_assignment_write
  on public.campus_lead_counselor_assignments;
create trigger prevent_retired_campus_lead_staff_assignment_write
before insert or update or delete on public.campus_lead_counselor_assignments
for each row execute function private.prevent_retired_campus_lead_staff_assignment_write();

revoke all on function public.assign_campus_lead_coach(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.unassign_campus_lead_coach(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.assign_campus_lead_counselor(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.unassign_campus_lead_counselor(uuid, uuid) from public, anon, authenticated, service_role;

-- Replace the obsolete Campus Lead/Coach hierarchy gate with active campus scope.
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
      and meeting.completed_at is null and meeting.starts_at >= now()
    order by meeting.starts_at, meeting.id limit 1
  ) next_meeting on true
  order by couple_name, counseling_case.id;
$$;

revoke all on function public.get_counseling_oversight_progress(uuid) from public, anon;
grant execute on function public.get_counseling_oversight_progress(uuid) to authenticated;

create or replace function public.get_oversight_counselor_teams(target_coach_team_id uuid)
returns table (id uuid, name text, campus_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select counselor.id, counselor.name, campus.name
  from public.groups counselor
  left join public.campuses campus on campus.id = counselor.campus_id
  where counselor.group_type = 'counselor_team' and counselor.active
    and exists (
      select 1 from public.supervision_assignments supervision
      join public.groups coach on coach.id = supervision.coach_group_id
        and coach.id = target_coach_team_id and coach.group_type = 'coach_team' and coach.active
      where supervision.counselor_group_id = counselor.id and supervision.ended_at is null
        and (
          private.current_user_has_role(array['admin', 'super_admin']::public.app_role[])
          or (private.current_user_has_role(array['coach']::public.app_role[])
            and exists (select 1 from public.group_members member where member.group_id = coach.id and member.profile_id = auth.uid() and member.ended_at is null))
          or (private.current_user_has_role(array['campus_lead']::public.app_role[])
            and private.current_user_oversees_campus(coach.campus_id))
        )
    )
  order by counselor.name;
$$;

revoke all on function public.get_oversight_counselor_teams(uuid) from public, anon;
grant execute on function public.get_oversight_counselor_teams(uuid) to authenticated;

-- Couple identity remains a summary projection and uses campus scope for Leads.
create or replace function public.get_counseling_oversight_couple_identity(
  target_team_id uuid,
  target_case_id uuid
)
returns table (
  counseling_case_id uuid,
  couple_group_id uuid,
  group_name text,
  profile_id uuid,
  first_name text,
  last_name text,
  photo_path text,
  gender text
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
      private.current_user_has_role(array['campus_lead']::public.app_role[]) as is_campus_lead,
      private.current_user_has_role(array['counselor']::public.app_role[]) as is_counselor
  ),
  active_staff_teams as (
    select team.id, team.group_type from public.groups team
    join public.group_members member on member.group_id = team.id
      and member.profile_id = (select profile_id from caller) and member.ended_at is null
    where team.active and team.group_type in ('coach_team', 'counselor_team', 'campus_lead_team')
  ),
  campus_lead_campuses as (
    select distinct assignment.campus_id
    from public.campus_lead_assignments assignment
    join public.campuses campus on campus.id = assignment.campus_id and campus.active
    where assignment.profile_id = (select profile_id from caller) and assignment.ended_at is null
      and (select is_campus_lead from caller)
      and private.current_user_oversees_campus(assignment.campus_id)
  ),
  allowed_teams as (
    select id from active_staff_teams
    union
    select team.id from public.groups team
    join campus_lead_campuses campus on campus.campus_id = team.campus_id
    where team.active and team.group_type in ('coach_team', 'counselor_team')
    union
    select supervision.counselor_group_id
    from public.supervision_assignments supervision
    join active_staff_teams coach on coach.id = supervision.coach_group_id and coach.group_type = 'coach_team'
    join public.groups counselor on counselor.id = supervision.counselor_group_id
      and counselor.active and counselor.group_type = 'counselor_team'
    where supervision.ended_at is null
      and (select is_coach from caller)
  ),
  active_counselor_assignment as (
    select counseling_case.id, counseling_case.couple_group_id, couple.name, team.id as team_id, team.campus_id
    from public.counseling_cases counseling_case
    join public.case_assignments assignment on assignment.counseling_case_id = counseling_case.id
      and assignment.assigned_group_id = target_team_id and assignment.assignment_type = 'counselor' and assignment.ended_at is null
    join public.groups team on team.id = assignment.assigned_group_id and team.active
      and team.group_type in ('coach_team', 'campus_lead_team', 'counselor_team')
    join public.groups couple on couple.id = counseling_case.couple_group_id and couple.group_type = 'couple'
    where counseling_case.id = target_case_id
      and exists (
        select 1 from caller
        where caller.profile_id is not null and (
          caller.is_admin
          or exists (select 1 from allowed_teams allowed where allowed.id = team.id)
          or ((caller.is_coach or caller.is_campus_lead or caller.is_counselor)
            and exists (select 1 from public.group_members member where member.group_id = team.id and member.profile_id = caller.profile_id and member.ended_at is null))
        )
      )
      and (not (select is_campus_lead from caller) or private.current_user_oversees_campus(team.campus_id)
        or exists (select 1 from active_staff_teams own where own.id = team.id))
  )
  select assignment.id, assignment.couple_group_id, assignment.name,
    profile.id, profile.first_name, profile.last_name, profile.photo_path, profile.gender
  from active_counselor_assignment assignment
  join public.group_members membership on membership.group_id = assignment.couple_group_id and membership.ended_at is null
  join public.profiles profile on profile.id = membership.profile_id
  order by profile.first_name, profile.last_name, profile.id;
$$;

revoke all on function public.get_counseling_oversight_couple_identity(uuid, uuid) from public, anon;
grant execute on function public.get_counseling_oversight_couple_identity(uuid, uuid) to authenticated;

-- Legacy assignment rows no longer prevent Counselor retirement. Team and Couple
-- history still blocks permanent deletion through the retained foreign keys.
create or replace function public.retire_counselor_team(target_group_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target public.groups%rowtype;
begin
  if actor is null
    or not exists (select 1 from public.profiles profile where profile.id = actor and profile.status = 'active')
    or not private.current_user_has_role(array['super_admin']::public.app_role[]) then
    raise exception 'Only an active Super Admin may retire Counselor teams';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_group_id::text, 0));
  select * into target from public.groups where id = target_group_id for update;
  if not found or target.group_type <> 'counselor_team' then raise exception 'Counselor team not found'; end if;
  if not target.active then raise exception 'Counselor team is already retired'; end if;
  if exists (select 1 from public.case_assignments where assigned_group_id = target_group_id and ended_at is null) then raise exception 'Team has active case assignments'; end if;
  if exists (select 1 from public.invitations where group_id = target_group_id and status = 'pending') then raise exception 'Team has pending invitations'; end if;
  if exists (select 1 from public.homework_completion_notifications where recipient_group_id = target_group_id and status in ('pending','processing','retry','queued','claimed'))
    or exists (select 1 from public.homework_completion_notification_deliveries where recipient_group_id = target_group_id and status in ('pending','processing','retry','queued','claimed')) then
    raise exception 'Team has pending notification workflows';
  end if;
  if exists (select 1 from public.supervision_assignments where counselor_group_id = target_group_id and ended_at is null) then
    raise exception 'Team has active Coach supervision';
  end if;
  update public.groups set active = false, updated_at = clock_timestamp() where id = target_group_id;
  update public.group_members set ended_at = clock_timestamp() where group_id = target_group_id and ended_at is null;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
    values(actor,'team.retired','group',target_group_id,jsonb_build_object('group_type','counselor_team','team_name',target.name));
  return true;
end;
$$;
revoke all on function public.retire_counselor_team(uuid) from public, anon;
grant execute on function public.retire_counselor_team(uuid) to authenticated;

create or replace function public.delete_disposable_team_graph(target_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_group public.groups%rowtype;
  member_ids uuid[];
  invitation_ids uuid[];
  invitation_auth_ids uuid[];
begin
  select * into target_group from public.groups
  where id = target_group_id and group_type in ('couple', 'coach_team', 'counselor_team', 'campus_lead_team') for update;
  if not found then raise exception 'Team not found'; end if;
  select coalesce(array_agg(profile_id), '{}'::uuid[]) into member_ids
  from public.group_members where group_id = target_group_id and ended_at is null;
  select coalesce(array_agg(id), '{}'::uuid[]), coalesce(array_agg(auth_user_id) filter (where auth_user_id is not null), '{}'::uuid[])
    into invitation_ids, invitation_auth_ids from public.invitations where group_id = target_group_id;

  if exists (select 1 from public.counseling_cases where couple_group_id = target_group_id)
    or exists (select 1 from public.case_assignments where assigned_group_id = target_group_id)
    or exists (select 1 from public.supervision_assignments where coach_group_id = target_group_id or counselor_group_id = target_group_id)
    or exists (select 1 from public.campus_lead_coach_assignments where campus_lead_group_id = target_group_id or coach_group_id = target_group_id)
    or exists (select 1 from public.campus_lead_counselor_assignments where campus_lead_group_id = target_group_id or counselor_group_id = target_group_id) then
    raise exception 'Team has retained ministry history';
  end if;
  if exists (select 1 from public.group_members where profile_id = any(member_ids) and group_id <> target_group_id and ended_at is null)
    or exists (select 1 from public.counseling_cases where created_by = any(member_ids))
    or exists (select 1 from public.case_assignments where assigned_by = any(member_ids) or assigned_profile_id = any(member_ids))
    or exists (select 1 from public.assessment_documents where profile_id = any(member_ids) or uploaded_by = any(member_ids))
    or exists (select 1 from public.invitations where invited_by = any(member_ids) and group_id is distinct from target_group_id) then
    raise exception 'Team member has retained or unrelated records';
  end if;

  delete from public.audit_events where entity_type = 'invitation' and entity_id = any(invitation_ids);
  delete from public.invitations where id = any(invitation_ids);
  delete from public.campus_lead_assignments where profile_id = any(member_ids);
  delete from public.group_members where group_id = target_group_id;
  delete from public.groups where id = target_group_id;
  return jsonb_build_object('profile_ids', member_ids, 'auth_user_ids', array(select distinct id from unnest(member_ids || invitation_auth_ids) id));
end;
$$;
revoke all on function public.delete_disposable_team_graph(uuid) from public, anon, authenticated;
grant execute on function public.delete_disposable_team_graph(uuid) to service_role;

-- Verifier cleanup may remove its other temporary records, but legacy staff
-- assignment rows are history and must never be removed by that RPC.
create or replace function public.cleanup_verifier_relationship_artifacts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  group_ids uuid[];
  case_ids uuid[];
  supervision_ids uuid[];
begin
  select coalesce(array_agg(distinct id), '{}'::uuid[]) into group_ids
  from public.groups
  where name like 'verify-cross-campus-counseling-%'
    or name like 'verify-campus-lead-coach-campus-%'
    or name like 'verify-campus-lead-counselor-%'
    or name ~ '^verify-campus-lead-[0-9]+([[:space:]-]|$)'
    or id in (
      select group_id from public.invitations
      where group_id is not null and email ~ '^verify-campus-lead-[0-9]+-.*@example[.]test$'
    );

  if exists (
    select 1 from public.campus_lead_coach_assignments
    where campus_lead_group_id = any(group_ids) or coach_group_id = any(group_ids)
  ) or exists (
    select 1 from public.campus_lead_counselor_assignments
    where campus_lead_group_id = any(group_ids) or counselor_group_id = any(group_ids)
  ) then
    raise exception 'verifier_cleanup_blocker:campus_lead_staff_assignment_history';
  end if;

  select coalesce(array_agg(id), '{}'::uuid[]) into case_ids
    from public.counseling_cases where couple_group_id = any(group_ids);
  select coalesce(array_agg(id), '{}'::uuid[]) into supervision_ids
    from public.supervision_assignments where coach_group_id = any(group_ids) or counselor_group_id = any(group_ids);
  delete from public.supervision_assignments where id = any(supervision_ids);
  delete from public.case_assignments where counseling_case_id = any(case_ids) or assigned_group_id = any(group_ids);
  delete from public.case_status_history where counseling_case_id = any(case_ids);
  delete from public.audit_events where entity_type = 'counseling_case' and entity_id = any(case_ids);
  delete from public.counseling_cases where id = any(case_ids);

  return jsonb_build_object(
    'campus_lead_counselor_assignments', 0,
    'campus_lead_coach_assignments', 0,
    'supervision_assignments', cardinality(supervision_ids),
    'case_assignments', 0,
    'case_status_history', 0,
    'counseling_cases', cardinality(case_ids)
  );
end;
$$;

revoke all on function public.cleanup_verifier_relationship_artifacts() from public, anon, authenticated;
grant execute on function public.cleanup_verifier_relationship_artifacts() to service_role;
