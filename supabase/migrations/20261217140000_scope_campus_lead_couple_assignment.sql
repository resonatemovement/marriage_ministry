-- Keep the existing Case creation and audit/history path, while making the
-- Campus Lead's counseling target and readiness checks authoritative in SQL.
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

  select counseling_case.campus_id into target_campus
  from public.counseling_cases counseling_case
  join public.groups couple on couple.id = counseling_case.couple_group_id
    and couple.group_type = 'couple' and couple.active
    and couple.campus_id = counseling_case.campus_id
  join public.campuses campus on campus.id = counseling_case.campus_id and campus.active
  where counseling_case.id = target_case_id
  for update of counseling_case;
  if target_campus is null or not private.current_user_oversees_campus(target_campus) then
    raise exception 'Counseling case is outside the Campus Lead scope';
  end if;

  select team.id into own_team_id
  from public.groups team
  join public.group_members membership on membership.group_id = team.id
    and membership.profile_id = actor and membership.ended_at is null
  where team.group_type = 'campus_lead_team'
    and team.campus_id = target_campus and team.active;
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

revoke execute on function public.assign_counseling_case_as_campus_lead(uuid, uuid, public.case_assignment_type, text) from public, anon;
grant execute on function public.assign_counseling_case_as_campus_lead(uuid, uuid, public.case_assignment_type, text) to authenticated;
