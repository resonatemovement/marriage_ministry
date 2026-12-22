-- Preserve operational team seats across invitation acceptance and name changes.
-- NULL means historical order cannot be proven; callers use a stable fallback
-- until an authorized user explicitly saves an order.
alter table public.invitations add column member_position smallint check (member_position between 1 and 2);
alter table public.group_members add column member_position smallint check (member_position between 1 and 2);

with ranked as (
  select i.id, row_number() over (partition by i.group_id order by a.audit_id)::smallint as position,
    count(*) over (partition by i.group_id) as invitation_count,
    count(a.audit_id) over (partition by i.group_id) as audited_count
  from public.invitations i
  join public.groups g on g.id = i.group_id and g.group_type in ('campus_lead_team','coach_team','counselor_team')
  left join lateral (
    select min(e.id) as audit_id from public.audit_events e
    where e.entity_type = 'invitation' and e.entity_id = i.id and e.event_type = 'invitation.created'
  ) a on true
)
update public.invitations i set member_position = ranked.position
from ranked where i.id = ranked.id and ranked.invitation_count = 2 and ranked.audited_count = 2;

update public.group_members m set member_position = i.member_position
from public.invitations i, public.profiles p
where p.id=m.profile_id and i.group_id = m.group_id
  and (i.auth_user_id = m.profile_id or (i.auth_user_id is null and lower(i.email)=lower(p.email)))
  and m.ended_at is null and i.member_position is not null;

with eligible as (
  select m.id,m.group_id,m.created_at from public.group_members m join public.groups g on g.id = m.group_id
  where m.ended_at is null and g.group_type in ('campus_lead_team','coach_team','counselor_team')
    and not exists (select 1 from public.invitations i where i.group_id = m.group_id)
), stats as (
  select group_id,count(*) as member_count,count(distinct created_at) as distinct_times
  from eligible group by group_id
), ranked as (
  select m.id, row_number() over (partition by m.group_id order by m.created_at)::smallint as position,
    stats.member_count,stats.distinct_times
  from eligible m join stats on stats.group_id=m.group_id
)
update public.group_members m set member_position = ranked.position
from ranked where m.id = ranked.id and ranked.member_count = 2 and ranked.distinct_times = 2;

create unique index invitations_staff_member_position_unique on public.invitations(group_id, member_position)
  where member_position is not null and status = 'pending';
create unique index group_members_active_position_unique on public.group_members(group_id, member_position)
  where ended_at is null and member_position is not null;

create or replace function private.set_staff_invitation_position()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.group_id is null or new.member_position is not null or not exists (
    select 1 from public.groups g where g.id = new.group_id and g.group_type in ('campus_lead_team','coach_team','counselor_team')
  ) then return new; end if;
  select seat.position into new.member_position from (values (1::smallint),(2::smallint)) seat(position)
    where not exists (select 1 from public.invitations i where i.group_id = new.group_id and i.status='pending' and i.member_position = seat.position)
      and not exists (select 1 from public.group_members m where m.group_id = new.group_id and m.ended_at is null and m.member_position = seat.position)
    order by seat.position limit 1;
  if new.member_position is null then raise exception 'Team has no available member position'; end if;
  return new;
end;
$$;

create function private.copy_pending_couple_gender_to_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare selected_gender text;
begin
  if not exists (select 1 from public.groups g where g.id=new.group_id and g.group_type='couple') then return new; end if;
  select i.gender into selected_gender from public.invitations i
  join public.profiles p on p.id=new.profile_id and lower(p.email)=i.email
  where i.group_id=new.group_id and i.intended_role='couple' and i.status in ('pending','accepted')
    and (i.auth_user_id=new.profile_id or i.auth_user_id is null)
  order by i.created_at desc,i.id limit 1;
  if selected_gender is not null then
    update public.profiles set gender=selected_gender
    where id=new.profile_id and gender is distinct from selected_gender;
  end if;
  return new;
end;
$$;
create trigger copy_pending_couple_gender_to_profile after insert on public.group_members
for each row execute function private.copy_pending_couple_gender_to_profile();
revoke all on function private.copy_pending_couple_gender_to_profile() from public, anon, authenticated;
create trigger set_staff_invitation_position before insert on public.invitations
for each row execute function private.set_staff_invitation_position();

create or replace function private.set_staff_membership_position()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare member_email text;
begin
  if new.member_position is not null or not exists (
    select 1 from public.groups g where g.id = new.group_id and g.group_type in ('campus_lead_team','coach_team','counselor_team')
  ) then return new; end if;
  select p.email into member_email from public.profiles p where p.id = new.profile_id;
  select i.member_position into new.member_position from public.invitations i
    where i.group_id = new.group_id and i.member_position is not null
      and (i.auth_user_id = new.profile_id or (i.auth_user_id is null and lower(i.email)=lower(member_email)))
    order by i.created_at, i.id limit 1;
  if new.member_position is null then
    select seat.position into new.member_position from (values (1::smallint),(2::smallint)) seat(position)
      where not exists (select 1 from public.group_members m where m.group_id = new.group_id and m.ended_at is null and m.member_position = seat.position)
        and not exists (select 1 from public.invitations i where i.group_id = new.group_id and i.status = 'pending' and i.member_position = seat.position)
      order by seat.position limit 1;
  end if;
  return new;
end;
$$;
create trigger set_staff_membership_position before insert on public.group_members
for each row execute function private.set_staff_membership_position();

create function public.get_campus_lead_couple_pending_invitations_v2(target_group_id uuid)
returns table (invitation_id uuid, first_name text, last_name text, email text, phone text, gender text,
  member_position smallint, campus_id uuid, last_delivery_succeeded_at timestamptz,
  delivery_error_category text, resend_eligible boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.current_user_has_role(array['campus_lead']::public.app_role[])
    or not exists (select 1 from public.groups couple
      join private.couple_affiliated_campuses(couple.id) affiliation on true
      where couple.id=target_group_id and couple.group_type='couple' and couple.active
        and private.current_user_oversees_campus(affiliation.campus_id)) then
    raise exception 'Not authorized to view Couple pending invitations';
  end if;
  return query select i.id,i.first_name,i.last_name,i.email,i.phone,i.gender,i.member_position,
    i.campus_id,i.last_delivery_succeeded_at,i.delivery_error_category,
    private.can_manage_campus_lead_invitation(i.id)
  from public.invitations i where i.group_id=target_group_id and i.intended_role='couple' and i.status='pending'
  order by i.id;
end;
$$;
revoke all on function public.get_campus_lead_couple_pending_invitations_v2(uuid) from public, anon;
grant execute on function public.get_campus_lead_couple_pending_invitations_v2(uuid) to authenticated;

create or replace function public.reorder_staff_team_members(
  target_group_id uuid, expected_member_keys uuid[], ordered_member_keys uuid[]
) returns boolean language plpgsql security definer set search_path = public, private, auth as $$
declare
  team public.groups%rowtype;
  seats jsonb;
  current_keys uuid[];
  seat jsonb;
  next_position smallint;
begin
  select * into team from public.groups where id = target_group_id for update;
  if not found or not team.active or team.group_type not in ('campus_lead_team','coach_team','counselor_team')
    or auth.uid() is null or not (
      private.current_user_has_role(array['admin','super_admin']::public.app_role[])
      or (private.current_user_has_role(array['campus_lead']::public.app_role[])
        and private.current_user_oversees_campus(team.campus_id))
    ) then raise exception 'Not authorized to reorder this team'; end if;
  with active_seats as (
    select m.profile_id as member_key,m.id as membership_id,i.id as invitation_id,
      coalesce(m.member_position,i.member_position) as position
    from public.group_members m
    left join public.invitations i on i.group_id=m.group_id and i.auth_user_id=m.profile_id
      and i.status in ('pending','accepted')
    where m.group_id=target_group_id and m.ended_at is null
  ), pending_seats as (
    select i.id as member_key,null::uuid as membership_id,i.id as invitation_id,i.member_position as position
    from public.invitations i where i.group_id=target_group_id and i.status='pending'
      and not exists (select 1 from public.group_members m where m.group_id=i.group_id and m.profile_id=i.auth_user_id and m.ended_at is null)
  ), all_seats as (select * from active_seats union all select * from pending_seats)
  select jsonb_agg(jsonb_build_object('key',member_key,'membership_id',membership_id,'invitation_id',invitation_id,'position',position))
    into seats from all_seats;
  select array_agg((item->>'key')::uuid order by (item->>'position')::smallint nulls last,(item->>'key')::uuid)
    into current_keys from jsonb_array_elements(coalesce(seats,'[]'::jsonb)) item;
  if coalesce(array_length(current_keys,1),0) <> 2 or current_keys is distinct from expected_member_keys
    or coalesce(array_length(ordered_member_keys,1),0) <> 2
    or (select array_agg(member_key order by member_key) from unnest(ordered_member_keys) as ordered(member_key))
       is distinct from (select array_agg(member_key order by member_key) from unnest(current_keys) as current_order(member_key))
    then raise exception 'Team order changed; reload before saving'; end if;
  if current_keys = ordered_member_keys then return false; end if;
  for seat in select * from jsonb_array_elements(seats) loop
    if seat->>'membership_id' is not null then
      update public.group_members set member_position=null where id=(seat->>'membership_id')::uuid;
    end if;
    if seat->>'invitation_id' is not null then
      update public.invitations set member_position=null where id=(seat->>'invitation_id')::uuid;
    end if;
  end loop;
  for seat in select * from jsonb_array_elements(seats) loop
    next_position := case when (seat->>'key')::uuid=ordered_member_keys[1] then 1 else 2 end;
    if seat->>'membership_id' is not null then
      update public.group_members set member_position=next_position where id=(seat->>'membership_id')::uuid;
    end if;
    if seat->>'invitation_id' is not null then
      update public.invitations set member_position=next_position where id=(seat->>'invitation_id')::uuid;
    end if;
  end loop;
  update public.groups set updated_at=now() where id=target_group_id;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
  values(auth.uid(),'team.members_reordered','group',target_group_id,
    jsonb_build_object('previous',expected_member_keys,'next',ordered_member_keys,'changed_at',clock_timestamp()));
  return true;
end;
$$;
revoke all on function public.reorder_staff_team_members(uuid,uuid[],uuid[]) from public, anon;
grant execute on function public.reorder_staff_team_members(uuid,uuid[],uuid[]) to authenticated;

-- Keep the existing campus authorization and RPC signature; expose stable seat positions.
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
        'onboarding_completed_at', profile.onboarding_completed_at,
        'member_position', membership.member_position
      ) order by membership.member_position nulls last, profile.id) as members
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
      'phone', invitation.phone,
      'status', invitation.status::text,
      'member_position', invitation.member_position
    ) order by invitation.member_position nulls last, invitation.id) as invitations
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


-- Preserve all existing Couple scope and aggregate behavior while ordering assigned-team member JSON.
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


-- Extend the existing gender audit guard only for authorized Campus Lead edits and invited-Couple transfer.
create or replace function private.guard_and_audit_profile_gender_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  selected_couple_group_id uuid;
  couple_group_ids uuid[];
  audit_details jsonb;
  has_rpc_context boolean := false;
  is_admin boolean;
  is_counselor boolean;
  is_campus_lead boolean;
  is_invitation_transfer boolean := false;
begin
  if new.gender is not distinct from old.gender then
    return new;
  end if;

  if new.gender is not null and new.gender not in ('male', 'female') then
    raise exception 'Invalid gender';
  end if;

  select array_agg(membership_history.group_id order by membership_history.group_id)
  into couple_group_ids
  from (
    select distinct couple.id as group_id
    from public.group_members membership
    join public.groups couple
      on couple.id = membership.group_id
     and couple.group_type = 'couple'
    where membership.profile_id = new.id
  ) membership_history;

  is_admin := actor is not null
    and private.current_user_has_role(array['super_admin', 'admin']::public.app_role[]);
  is_counselor := actor is not null
    and private.current_user_has_role(array['counselor']::public.app_role[]);
  is_campus_lead := actor is not null
    and private.current_user_has_role(array['campus_lead']::public.app_role[]);

  select context.couple_group_id
  into selected_couple_group_id
  from private.profile_gender_change_context context
  where context.transaction_id = txid_current()
    and context.profile_id = new.id
    and context.actor_id is not distinct from actor;
  has_rpc_context := found;

  if has_rpc_context then
    if not (selected_couple_group_id = any(coalesce(couple_group_ids, array[]::uuid[]))) then
      raise exception 'Gender update context does not match Couple membership';
    end if;

    if is_admin then
      null;
    elsif is_campus_lead and exists (
      select 1 from private.couple_affiliated_campuses(selected_couple_group_id) affiliation
      where private.current_user_oversees_campus(affiliation.campus_id)
    ) then
      null;
    elsif is_counselor and exists (
      select 1
      from public.counseling_cases counseling_case
      join public.case_assignments assignment
        on assignment.counseling_case_id = counseling_case.id
       and assignment.assignment_type = 'counselor'
       and assignment.ended_at is null
      join public.groups couple
        on couple.id = counseling_case.couple_group_id
       and couple.group_type = 'couple'
       and couple.active
      join public.group_members couple_membership
        on couple_membership.group_id = couple.id
       and couple_membership.profile_id = new.id
       and couple_membership.ended_at is null
      join public.groups counselor_team
        on counselor_team.id = assignment.assigned_group_id
       and counselor_team.group_type = 'counselor_team'
       and counselor_team.active
      join public.group_members counselor_membership
        on counselor_membership.group_id = counselor_team.id
       and counselor_membership.profile_id = actor
       and counselor_membership.ended_at is null
      where counseling_case.couple_group_id = selected_couple_group_id
        and counseling_case.status in ('active', 'pending_final')
        and counseling_case.closed_at is null
    ) then
      null;
    else
      raise exception 'Not authorized to update profile gender';
    end if;
  elsif is_admin then
    if coalesce(cardinality(couple_group_ids), 0) = 0 then
      raise exception 'Profile does not have Couple membership history';
    end if;
    if cardinality(couple_group_ids) = 1 then
      selected_couple_group_id := couple_group_ids[1];
    end if;
  elsif is_counselor then
    raise exception 'Counselor gender changes must use the authorized RPC';
  else
    -- This nested write comes only from the existing Couple membership trigger.
    -- Activation has already attached the Couple role but is still in a
    -- password-required/onboarding state, so the normal active-role helper is
    -- intentionally not applicable here.
    is_invitation_transfer := pg_trigger_depth() > 1
      and old.gender is null
      and new.gender is not null
      and (
        current_setting('role', true) = 'service_role'
        or (
          actor = new.id
          and exists (
            select 1
            from public.profiles activation_profile
            join public.profile_roles activation_role
              on activation_role.profile_id = activation_profile.id
             and activation_role.role = 'couple'
            where activation_profile.id = new.id
              and activation_profile.status in ('password_required', 'onboarding')
          )
        )
      );

    if is_invitation_transfer then
      select couple.id
      into selected_couple_group_id
      from public.group_members membership
      join public.groups couple
        on couple.id = membership.group_id
       and couple.group_type = 'couple'
      join public.intake_requests request
        on request.invited_group_id = couple.id
      join public.intake_request_people person
        on person.intake_request_id = request.id
       and person.gender = new.gender
      join public.profiles profile
        on profile.id = membership.profile_id
       and lower(person.email) = lower(profile.email)
      where membership.profile_id = new.id
        and membership.ended_at is null
        and couple_group_ids is not null
        and couple.id = any(couple_group_ids)
      order by request.created_at desc, request.id
      limit 1;
    end if;

    if selected_couple_group_id is null and pg_trigger_depth() > 1
      and (actor = new.id or current_setting('role', true) = 'service_role')
      and exists (select 1 from public.profiles p where p.id=new.id and p.status in ('password_required','onboarding')) then
      select couple.id into selected_couple_group_id
      from public.group_members membership
      join public.groups couple on couple.id=membership.group_id and couple.group_type='couple'
      join public.invitations invitation on invitation.group_id=couple.id
        and (invitation.auth_user_id=new.id or invitation.email=new.email)
        and invitation.intended_role='couple' and invitation.gender=new.gender
        and invitation.status in ('pending','accepted')
      where membership.profile_id=new.id and membership.ended_at is null
      order by invitation.created_at desc,invitation.id limit 1;
    end if;
    if selected_couple_group_id is null then
      raise exception 'Not authorized to update profile gender';
    end if;
  end if;

  audit_details := jsonb_build_object(
    'couple_group_ids', coalesce(to_jsonb(couple_group_ids), '[]'::jsonb),
    'old_gender', old.gender,
    'new_gender', new.gender,
    'gender', new.gender
  );
  if selected_couple_group_id is not null then
    audit_details := audit_details || jsonb_build_object('couple_group_id', selected_couple_group_id);
  end if;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (actor, 'profile.gender_updated', 'profile', new.id, audit_details);

  if has_rpc_context then
    delete from private.profile_gender_change_context context
    where context.transaction_id = txid_current()
      and context.profile_id = new.id
      and context.actor_id = actor;
  end if;

  return new;
end;
$$;


-- Registered member edits use one locked, stale-checked authorization path.
-- Email stays immutable once an account has been activated.
create function public.update_managed_member_details(
  target_group_id uuid, target_profile_id uuid,
  expected_first_name text, expected_last_name text, expected_phone text, expected_gender text, expected_email text,
  next_first_name text, next_last_name text, next_phone text, next_gender text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  member public.profiles%rowtype;
  team public.groups%rowtype;
  is_admin boolean;
  is_couple boolean;
  is_standalone boolean;
  normalized_phone text := nullif(btrim(next_phone),'');
  normalized_gender text := nullif(btrim(next_gender),'');
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  is_admin := private.current_user_has_role(array['admin','super_admin']::public.app_role[]);
  if not is_admin and not private.current_user_has_role(array['campus_lead']::public.app_role[]) then
    raise exception 'Not authorized to edit member details';
  end if;
  if exists (select 1 from public.profile_roles r where r.profile_id=target_profile_id and r.role='super_admin')
    and not private.current_user_has_role(array['super_admin']::public.app_role[]) then
    raise exception 'Super Admin permission is required';
  end if;
  select * into member from public.profiles where id=target_profile_id for update;
  if not found or member.status = 'invited' then
    raise exception 'Member account is not registered';
  end if;
  if member.first_name is distinct from expected_first_name or member.last_name is distinct from expected_last_name
    or member.phone is distinct from nullif(expected_phone,'') or member.gender is distinct from nullif(expected_gender,'')
    or member.email is distinct from expected_email then
    raise exception 'Member details changed since this form opened';
  end if;
  if length(btrim(coalesce(next_first_name,''))) not between 1 and 80
    or length(btrim(coalesce(next_last_name,''))) not between 1 and 80
    or (normalized_phone is not null and normalized_phone !~ '^\+1[0-9]{10}$')
    or (normalized_gender is not null and normalized_gender not in ('male','female')) then
    raise exception 'Invalid member details';
  end if;
  select * into team from public.groups where id=target_group_id and active;
  is_standalone := not found and target_group_id=target_profile_id;
  if is_standalone then
    if not is_admin or not exists (select 1 from public.profile_roles r where r.profile_id=target_profile_id and r.role in ('admin','super_admin','author'))
      then raise exception 'Not authorized to edit standalone profile'; end if;
  else
    if team.id is null or team.group_type not in ('couple','campus_lead_team','coach_team','counselor_team')
      or not exists (select 1 from public.group_members m where m.group_id=team.id and m.profile_id=target_profile_id and m.ended_at is null)
      then raise exception 'Member does not belong to this team'; end if;
    if not is_admin then
      if team.group_type not in ('couple','coach_team','counselor_team')
        or exists (select 1 from public.profile_roles r where r.profile_id=target_profile_id and r.role in ('admin','super_admin','author','campus_lead'))
        or not (
          (team.group_type='couple' and exists (select 1 from private.couple_affiliated_campuses(team.id) affiliation
            where private.current_user_oversees_campus(affiliation.campus_id)))
          or (team.group_type in ('coach_team','counselor_team') and private.current_user_oversees_campus(team.campus_id))
        ) then raise exception 'Not authorized to edit this member'; end if;
    end if;
  end if;
  is_couple := not is_standalone and team.group_type='couple';
  if is_couple then
    if normalized_phone is null or normalized_gender is null then raise exception 'Couple phone and gender are required'; end if;
  elsif normalized_gender is distinct from member.gender then
    raise exception 'Gender is only editable for Couple members';
  end if;
  if member.first_name=btrim(next_first_name) and member.last_name=btrim(next_last_name)
    and member.phone is not distinct from normalized_phone and member.gender is not distinct from normalized_gender
    then return false; end if;
  if is_couple and member.gender is distinct from normalized_gender then
    insert into private.profile_gender_change_context(transaction_id,profile_id,actor_id,couple_group_id)
      values(txid_current(),target_profile_id,auth.uid(),team.id);
  end if;
  update public.profiles set first_name=btrim(next_first_name),last_name=btrim(next_last_name),phone=normalized_phone,
    gender=case when is_couple then normalized_gender else gender end where id=target_profile_id;
  if not is_standalone then update public.groups set updated_at=now() where id=team.id; end if;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
  values(auth.uid(),'profile.details_updated','profile',target_profile_id,
    jsonb_build_object('group_id',case when is_standalone then null else team.id end,
      'previous',jsonb_build_object('first_name',member.first_name,'last_name',member.last_name,'phone',member.phone,'gender',member.gender,'email',member.email),
      'next',jsonb_build_object('first_name',btrim(next_first_name),'last_name',btrim(next_last_name),'phone',normalized_phone,'gender',case when is_couple then normalized_gender else member.gender end,'email',member.email),
      'changed_at',clock_timestamp()));
  return true;
end;
$$;
revoke all on function public.update_managed_member_details(uuid,uuid,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.update_managed_member_details(uuid,uuid,text,text,text,text,text,text,text,text,text) to authenticated;
