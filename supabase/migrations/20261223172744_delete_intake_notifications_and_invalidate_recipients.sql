-- Remove only notification rows that reference the Intake being permanently
-- deleted, then invalidate the private inbox topics its current recipients use.
-- The existing RESTRICT foreign key remains unchanged as a safety net for any
-- deletion path that does not use this guarded RPC.
begin;

create or replace function public.delete_disposable_intake_graph(target_intake_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_intake public.intake_requests%rowtype;
  target_group public.groups%rowtype;
  member_ids uuid[] := '{}'::uuid[];
  invitation_ids uuid[] := '{}'::uuid[];
  invitation_auth_ids uuid[] := '{}'::uuid[];
  has_admin_notification_recipient boolean := false;
  has_campus_lead_notification_recipient boolean := false;
begin
  select * into target_intake
  from public.intake_requests
  where id = target_intake_id
  for update;
  if not found then raise exception 'Intake Request not found'; end if;

  -- Resolve currently authorized inbox routes before deleting notifications.
  -- Old notifications whose recipients no longer have access do not authorize
  -- a new Realtime route; existing topic RLS remains authoritative as well.
  select exists (
    select 1
    from public.in_app_notifications notification
    join public.profiles profile
      on profile.id = notification.recipient_profile_id
     and profile.status = 'active'
    join public.profile_roles role
      on role.profile_id = profile.id
     and role.role in ('admin', 'super_admin')
    where notification.intake_request_id = target_intake_id
  ) into has_admin_notification_recipient;

  if target_intake.campus_id is not null then
    select exists (
      select 1
      from public.in_app_notifications notification
      join public.profiles profile
        on profile.id = notification.recipient_profile_id
       and profile.status = 'active'
      join public.profile_roles role
        on role.profile_id = profile.id
       and role.role = 'campus_lead'
      join public.campus_lead_assignments assignment
        on assignment.profile_id = profile.id
       and assignment.campus_id = target_intake.campus_id
       and assignment.ended_at is null
      join public.campuses campus
        on campus.id = assignment.campus_id
       and campus.active
      where notification.intake_request_id = target_intake_id
    ) into has_campus_lead_notification_recipient;
  end if;

  if target_intake.invited_group_id is not null then
    select * into target_group
    from public.groups
    where id = target_intake.invited_group_id
      and group_type = 'couple'
    for update;
    if not found then raise exception 'intake_delete_blocker:generated_couple_not_exclusively_owned'; end if;
    if exists (
      select 1 from public.intake_requests
      where invited_group_id = target_group.id and id <> target_intake_id
    ) then raise exception 'intake_delete_blocker:generated_couple_not_exclusively_owned'; end if;

    select coalesce(array_agg(profile_id), '{}'::uuid[])
      into member_ids
    from public.group_members
    where group_id = target_group.id and ended_at is null;
    select coalesce(array_agg(id), '{}'::uuid[]),
      coalesce(array_agg(auth_user_id) filter (where auth_user_id is not null), '{}'::uuid[])
      into invitation_ids, invitation_auth_ids
    from public.invitations
    where group_id = target_group.id;

    if exists (select 1 from public.counseling_cases where couple_group_id = target_group.id) then raise exception 'intake_delete_blocker:counseling_case_history'; end if;
    if exists (select 1 from public.case_assignments where assigned_group_id = target_group.id) then raise exception 'intake_delete_blocker:counselor_assignment_history'; end if;
    if exists (select 1 from public.supervision_assignments where coach_group_id = target_group.id or counselor_group_id = target_group.id) then raise exception 'intake_delete_blocker:active_supervision_relationship'; end if;
    if exists (select 1 from public.campus_lead_coach_assignments where campus_lead_group_id = target_group.id or coach_group_id = target_group.id) then raise exception 'intake_delete_blocker:campus_lead_operational_assignment'; end if;
    if exists (select 1 from public.group_members where profile_id = any(member_ids) and group_id <> target_group.id and ended_at is null) then raise exception 'intake_delete_blocker:member_in_another_active_team'; end if;
    if exists (select 1 from public.counseling_cases where created_by = any(member_ids)) or exists (select 1 from public.case_assignments where assigned_by = any(member_ids) or assigned_profile_id = any(member_ids)) then raise exception 'intake_delete_blocker:member_ministry_history'; end if;
    if exists (select 1 from public.assessment_documents where profile_id = any(member_ids) or uploaded_by = any(member_ids)) then raise exception 'intake_delete_blocker:assessment_documents'; end if;
    if exists (select 1 from public.invitations where invited_by = any(member_ids) and group_id is distinct from target_group.id) then raise exception 'intake_delete_blocker:shared_or_non_owned_invitation'; end if;
  end if;

  -- Deliberately has no read_at predicate: read and unread notifications for
  -- this exact Intake are both owned by the Intake deletion lifecycle. This
  -- remains in the same transaction as all existing deletion and safety work.
  delete from public.in_app_notifications
  where intake_request_id = target_intake_id;

  if has_admin_notification_recipient then
    perform private.send_people_realtime_signal(
      'people:admin', 'in_app_notification_changed'
    );
  end if;
  if has_campus_lead_notification_recipient then
    perform private.send_people_realtime_signal(
      'people:campus:' || target_intake.campus_id::text,
      'in_app_notification_changed'
    );
  end if;

  delete from public.notification_deliveries
  where related_entity_type = 'intake_request'
    and related_entity_id = target_intake_id;
  delete from public.intake_request_status_history where intake_request_id = target_intake_id;
  delete from public.intake_request_people where intake_request_id = target_intake_id;
  delete from public.audit_events where entity_type = 'intake_request' and entity_id = target_intake_id;
  delete from public.intake_requests where id = target_intake_id;

  if target_group.id is not null then
    delete from public.audit_events where entity_type = 'invitation' and entity_id = any(invitation_ids);
    delete from public.invitations where id = any(invitation_ids);
    delete from public.campus_lead_assignments where profile_id = any(member_ids);
    delete from public.group_members where group_id = target_group.id;
    delete from public.groups where id = target_group.id;
  end if;

  return jsonb_build_object(
    'profile_ids', member_ids,
    'auth_user_ids', array(select distinct id from unnest(member_ids || invitation_auth_ids) id)
  );
end;
$$;

revoke all on function public.delete_disposable_intake_graph(uuid) from public, anon, authenticated;
grant execute on function public.delete_disposable_intake_graph(uuid) to service_role;

commit;
