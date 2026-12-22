-- Reuse the canonical Intake management helper so Campus Leads are limited to
-- active assigned campuses while Admin and Super Admin remain organization-wide.
create or replace function public.correct_intake_request_review_status(
  target_request_id uuid,
  target_status public.intake_request_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  current_request public.intake_requests%rowtype;
  linked_couple_exists boolean := false;
begin
  if actor_id is null
    or not (select private.current_user_can_manage_intake(target_request_id)) then
    raise exception 'Not authorized to correct this Intake Request status';
  end if;

  perform public.assert_view_as_writes_allowed();

  select request.*
    into current_request
    from public.intake_requests as request
   where request.id = target_request_id
   for update;

  if not found then
    raise exception 'Intake Request not found';
  end if;

  if target_status is null or not (
    (current_request.status = 'ready_for_review' and target_status = 'under_review')
    or (current_request.status = 'under_review' and target_status = 'ready_for_review')
  ) then
    raise exception 'Invalid Intake Request status correction';
  end if;

  if current_request.invited_group_id is not null
    or exists (
      select 1
        from public.invitations as invitation
        join public.intake_request_people as person
          on lower(btrim(invitation.email)) = lower(btrim(person.email))
       where person.intake_request_id = target_request_id
    ) then
    raise exception 'Intake Request status cannot be corrected after Couple invitations exist';
  end if;

  if exists (
    select 1
      from public.counseling_cases as counseling_case
      join public.groups as couple_group on couple_group.id = counseling_case.couple_group_id
      join public.group_members as member on member.group_id = couple_group.id
      join public.profiles as profile on profile.id = member.profile_id
      join public.intake_request_people as person
        on lower(btrim(person.email)) = lower(btrim(profile.email))
     where person.intake_request_id = target_request_id
  ) then
    raise exception 'Intake Request status cannot be corrected after a Counseling Case exists';
  end if;

  select exists (
    select 1
      from public.groups as couple_group
      join public.group_members as member on member.group_id = couple_group.id
      join public.profiles as profile on profile.id = member.profile_id
      join public.intake_request_people as person
        on lower(btrim(person.email)) = lower(btrim(profile.email))
     where person.intake_request_id = target_request_id
       and couple_group.group_type = 'couple'::public.group_type
  ) into linked_couple_exists;

  if linked_couple_exists then
    raise exception 'Intake Request status cannot be corrected after a linked Couple record exists';
  end if;

  update public.intake_requests as request
     set status = target_status
   where request.id = target_request_id;

  insert into public.intake_request_status_history
    (intake_request_id, from_status, to_status, changed_by, note)
  values
    (target_request_id, current_request.status, target_status, actor_id, 'Status corrected by Admin or Campus Lead');

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (
    actor_id,
    'intake_request.status_corrected',
    'intake_request',
    target_request_id,
    jsonb_build_object('from_status', current_request.status, 'to_status', target_status)
  );
end;
$$;

revoke execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) from public, anon;
grant execute on function public.correct_intake_request_review_status(uuid, public.intake_request_status) to authenticated;
