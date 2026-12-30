-- Keep restrictive notification FKs and clear only selected DEV reset or
-- synthetic verifier Case descendants in child-first transactional order.
begin;

-- Permit immutable Homework notification history cleanup in exactly two
-- existing DEV-only paths: an authenticated Super Admin reset, or the
-- service-only verifier cleanup while it has scoped both transaction-local
-- case IDs. No caller can use this trigger helper directly.
create or replace function private.dev_reset_may_delete_homework_notification(
  target_notification_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  reset_case_id uuid := nullif(current_setting('app.dev_reset_counseling_case_id', true), '')::uuid;
  verifier_case_id uuid := nullif(current_setting('app.dev_reset_verifier_cleanup_case_id', true), '')::uuid;
begin
  if reset_case_id is null
    or auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1' then
    return false;
  end if;

  if auth.uid() is not null then
    return private.current_user_has_role(array['super_admin']::public.app_role[])
      and exists (
        select 1
        from public.homework_completion_notifications notification
        where notification.id = target_notification_id
          and notification.counseling_case_id = reset_case_id
      );
  end if;

  return auth.jwt() ->> 'role' = 'service_role'
    and verifier_case_id = reset_case_id
    and exists (
      select 1
      from public.homework_completion_notifications notification
      where notification.id = target_notification_id
        and notification.counseling_case_id = verifier_case_id
    );
end;
$$;
revoke all on function private.dev_reset_may_delete_homework_notification(uuid)
  from public, anon, authenticated, service_role;

-- Permit append-only Homework audit cleanup only for the existing DEV Super
-- Admin reset or the service-only verifier cleanup scoped to the same Case.
create or replace function private.validate_homework_audit_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reset_case_id uuid := nullif(current_setting('app.dev_reset_counseling_case_id', true), '')::uuid;
  verifier_case_id uuid := nullif(current_setting('app.dev_reset_verifier_cleanup_case_id', true), '')::uuid;
begin
  if tg_op = 'DELETE' then
    if reset_case_id is not null
       and reset_case_id = (select assignment.counseling_case_id
         from public.homework_assignments assignment
         where assignment.id = old.homework_assignment_id)
       and auth.jwt() ->> 'iss' = 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1'
       and (
         (auth.uid() is not null
           and private.current_user_has_role(array['super_admin']::public.app_role[]))
         or (auth.uid() is null
           and auth.jwt() ->> 'role' = 'service_role'
           and verifier_case_id = reset_case_id)
       ) then
      return old;
    end if;
    raise exception 'Homework audit events are append-only';
  end if;
  if tg_op = 'UPDATE' then raise exception 'Homework audit events are append-only'; end if;

  if (new.homework_assignment_id is not null and not exists (
        select 1 from public.homework_assignments assignment
        where assignment.id = new.homework_assignment_id and assignment.homework_id = new.homework_id
      ))
     or (new.from_version_id is not null and not exists (
        select 1 from public.homework_versions version_row
        where version_row.id = new.from_version_id and version_row.homework_id = new.homework_id
      ))
     or (new.to_version_id is not null and not exists (
        select 1 from public.homework_versions version_row
        where version_row.id = new.to_version_id and version_row.homework_id = new.homework_id
      )) then
    raise exception 'Homework audit references must belong to the event Homework';
  end if;
  return new;
end;
$$;

create policy people_notification_realtime_recipient_read
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and case
    when realtime.topic() ~ '^people:notification:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.current_user_is_active()
      and split_part(realtime.topic(), ':', 3)::uuid = (select auth.uid())
    else false
  end
);

-- Keep the restrictive guard in lockstep with the additional permissive
-- recipient policy, so another permissive policy cannot widen topic access.
drop policy if exists people_teams_realtime_scope_guard on realtime.messages;
create policy people_teams_realtime_scope_guard
on realtime.messages as restrictive for select to authenticated
using (
  extension = 'broadcast'
  and case
    when realtime.topic() = 'people:admin'
      then private.current_user_has_role(array['super_admin', 'admin']::public.app_role[])
    when realtime.topic() ~ '^people:team:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.current_user_is_active()
        and private.current_user_can_access_group(split_part(realtime.topic(), ':', 3)::uuid)
    when realtime.topic() ~ '^people:campus:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.current_user_is_active()
        and private.current_user_oversees_campus(split_part(realtime.topic(), ':', 3)::uuid)
    when realtime.topic() ~ '^people:notification:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.current_user_is_active()
        and split_part(realtime.topic(), ':', 3)::uuid = (select auth.uid())
    else false
  end
);

create or replace function public.reset_counseling_journey(
  target_case_id uuid,
  reset_confirmation text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_status public.case_status;
  lifecycle_session_ids uuid[];
  notification_recipient_ids uuid[] := array[]::uuid[];
  notification_recipient_id uuid;
begin
  if actor is null or not private.current_user_has_role(array['super_admin']::public.app_role[]) then
    raise exception 'Not authorized';
  end if;
  if auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1' then
    raise exception 'Counseling journey reset is available only in DEV';
  end if;
  if reset_confirmation is distinct from 'RESET' then
    raise exception 'Type exact uppercase RESET to continue';
  end if;

  select case_row.status
  into current_status
  from public.counseling_cases case_row
  where case_row.id = target_case_id
  for update;
  if not found then raise exception 'Counseling case is unavailable'; end if;
  if current_status not in ('matched', 'active', 'pending_final', 'finished', 'inactive') then
    raise exception 'Only a matched or previously active counseling case can be reset';
  end if;

  select coalesce(array_agg(session_row.id), array[]::uuid[])
  into lifecycle_session_ids
  from public.case_sessions session_row
  where session_row.counseling_case_id = target_case_id;

  perform set_config('app.dev_reset_counseling_case_id', target_case_id::text, true);

  -- Capture the exact recipients before deleting their read or unread notices.
  -- The completion parent is constrained by counseling_case_id, never by a
  -- caller-provided notification or recipient identifier.
  select coalesce(array_agg(distinct inbox.recipient_profile_id), array[]::uuid[])
  into notification_recipient_ids
  from public.in_app_notifications inbox
  join public.homework_completion_notifications completion
    on completion.id = inbox.homework_completion_notification_id
  where inbox.notification_type = 'homework_completed'
    and completion.counseling_case_id = target_case_id;

  delete from public.homework_completion_notification_provider_evidence evidence
  using public.homework_completion_notification_attempts attempt,
    public.homework_completion_notifications notification
  where evidence.attempt_id = attempt.id
    and attempt.notification_id = notification.id
    and notification.counseling_case_id = target_case_id;

  delete from public.homework_completion_notification_events event
  using public.homework_completion_notifications notification
  where event.notification_id = notification.id
    and notification.counseling_case_id = target_case_id;

  delete from public.homework_completion_notification_payloads payload
  using public.homework_completion_notifications notification
  where payload.notification_id = notification.id
    and notification.counseling_case_id = target_case_id;

  delete from public.homework_completion_notification_attempts attempt
  using public.homework_completion_notifications notification
  where attempt.notification_id = notification.id
    and notification.counseling_case_id = target_case_id;

  delete from public.homework_completion_notification_deliveries delivery
  using public.homework_completion_notifications notification
  where delivery.notification_id = notification.id
    and notification.counseling_case_id = target_case_id;

  -- Remove only the completion-cycle notices whose restrictive FK points to
  -- a parent from this case. Read state is intentionally irrelevant.
  delete from public.in_app_notifications inbox
  using public.homework_completion_notifications completion
  where inbox.homework_completion_notification_id = completion.id
    and inbox.notification_type = 'homework_completed'
    and completion.counseling_case_id = target_case_id;

  delete from public.homework_completion_notifications notification
  where notification.counseling_case_id = target_case_id;

  -- Preserve the pre-existing cleanup of other Session-scoped notices.
  delete from public.in_app_notifications notification
  where notification.case_session_id = any(lifecycle_session_ids);

  update public.assessment_case_schedules schedule
  set case_session_id = null,
      progression_case_session_id = null,
      updated_at = now()
  where schedule.counseling_case_id = target_case_id
    and (schedule.case_session_id = any(lifecycle_session_ids)
      or schedule.progression_case_session_id = any(lifecycle_session_ids));

  -- These immutable snapshots belong to the removed Case Session lifecycle.
  -- Deleting them here releases the restrictive FK before the existing reset
  -- implementation deletes Case Sessions. Reusable published versions/pages
  -- remain untouched.
  delete from public.case_session_counselor_material_snapshots snapshot
  where snapshot.case_session_id = any(lifecycle_session_ids);

  perform public.reset_counseling_journey_impl(target_case_id, reset_confirmation);

  delete from public.audit_events event
  where event.entity_type = 'case_session'
    and event.entity_id = any(lifecycle_session_ids);

  delete from public.homework_audit_events event
  using public.homework_assignments assignment
  where event.homework_assignment_id = assignment.id
    and assignment.counseling_case_id = target_case_id;

  perform set_config('app.dev_reset_counseling_case_id', '', true);

  delete from public.homework_assignments assignment
  where assignment.counseling_case_id = target_case_id;

  -- Each affected user receives only a payload-minimal signal on their own
  -- private topic. This happens after the reset's last operation succeeds.
  foreach notification_recipient_id in array notification_recipient_ids loop
    perform private.send_people_realtime_signal(
      'people:notification:' || notification_recipient_id::text,
      'in_app_notification_changed'
    );
  end loop;
end;
$$;

revoke execute on function public.reset_counseling_journey(uuid, text)
  from public, anon, authenticated;
grant execute on function public.reset_counseling_journey(uuid, text) to authenticated;

-- The existing cleanup RPC is service-only and selects groups by its
-- established verifier-name boundary. Give that RPC the same child-first
-- cleanup only for Cases derived from those selected synthetic groups.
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
  case_id uuid;
  case_recipient_ids uuid[];
  notification_recipient_ids uuid[] := array[]::uuid[];
  notification_recipient_id uuid;
begin
  if auth.jwt() ->> 'role' is distinct from 'service_role'
    or auth.jwt() ->> 'iss' is distinct from 'https://lctkqjjkhpyootwvttvj.supabase.co/auth/v1' then
    raise exception 'Verifier relationship cleanup is available only to the DEV service role';
  end if;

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

  -- The scope GUCs are set only after the existing name boundary yields a Case
  -- ID. Each immutable child trigger checks that the parent's Case matches it.
  foreach case_id in array case_ids loop
    perform set_config('app.dev_reset_counseling_case_id', case_id::text, true);
    perform set_config('app.dev_reset_verifier_cleanup_case_id', case_id::text, true);

    select coalesce(array_agg(distinct inbox.recipient_profile_id), array[]::uuid[])
    into case_recipient_ids
    from public.in_app_notifications inbox
    join public.homework_completion_notifications completion
      on completion.id = inbox.homework_completion_notification_id
    where completion.counseling_case_id = case_id
      and inbox.notification_type = 'homework_completed';
    notification_recipient_ids := array(
      select distinct recipient_id
      from unnest(notification_recipient_ids || case_recipient_ids) as recipients(recipient_id)
    );

    delete from public.homework_completion_notification_provider_evidence evidence
    using public.homework_completion_notification_attempts attempt,
      public.homework_completion_notifications notification
    where evidence.attempt_id = attempt.id
      and attempt.notification_id = notification.id
      and notification.counseling_case_id = case_id;

    delete from public.homework_completion_notification_events event
    using public.homework_completion_notifications notification
    where event.notification_id = notification.id
      and notification.counseling_case_id = case_id;

    delete from public.homework_completion_notification_payloads payload
    using public.homework_completion_notifications notification
    where payload.notification_id = notification.id
      and notification.counseling_case_id = case_id;

    delete from public.homework_completion_notification_attempts attempt
    using public.homework_completion_notifications notification
    where attempt.notification_id = notification.id
      and notification.counseling_case_id = case_id;

    delete from public.homework_completion_notification_deliveries delivery
    using public.homework_completion_notifications notification
    where delivery.notification_id = notification.id
      and notification.counseling_case_id = case_id;

    delete from public.in_app_notifications inbox
    using public.homework_completion_notifications completion
    where inbox.homework_completion_notification_id = completion.id
      and inbox.notification_type = 'homework_completed'
      and completion.counseling_case_id = case_id;

    delete from public.homework_completion_notifications completion
    where completion.counseling_case_id = case_id;

    delete from public.in_app_notifications inbox
    where inbox.case_session_id in (
      select session_row.id from public.case_sessions session_row
      where session_row.counseling_case_id = case_id
    );

    -- These rows are also owned by this verifier-bounded Case. Remove the
    -- restrictive descendants in child-first order before deleting the Case.
    delete from public.case_session_meetings meeting
    where meeting.counseling_case_id = case_id;
    delete from public.case_session_counselor_material_snapshots snapshot
    using public.case_sessions session_row
    where snapshot.case_session_id = session_row.id
      and session_row.counseling_case_id = case_id;
    delete from public.case_session_material_blocks material_block
    using public.case_sessions session_row
    where material_block.case_session_id = session_row.id
      and session_row.counseling_case_id = case_id;

    delete from public.assessment_responses response
    using public.assessment_attempts attempt,
      public.assessment_participant_assignments participant_assignment
    where response.attempt_id = attempt.id
      and attempt.participant_assignment_id = participant_assignment.id
      and participant_assignment.counseling_case_id = case_id;
    delete from public.assessment_attempt_scores score
    using public.assessment_attempts attempt,
      public.assessment_participant_assignments participant_assignment
    where score.attempt_id = attempt.id
      and attempt.participant_assignment_id = participant_assignment.id
      and participant_assignment.counseling_case_id = case_id;
    delete from public.assessment_attempts attempt
    using public.assessment_participant_assignments participant_assignment
    where attempt.participant_assignment_id = participant_assignment.id
      and participant_assignment.counseling_case_id = case_id;
    delete from public.assessment_participant_assignments participant_assignment
    where participant_assignment.counseling_case_id = case_id;
    delete from public.assessment_case_schedules schedule
    where schedule.counseling_case_id = case_id;
    delete from public.assessment_case_overrides case_override
    where case_override.counseling_case_id = case_id;
    delete from public.assessment_documents document
    where document.counseling_case_id = case_id;

    delete from public.homework_answers answer
    using public.homework_participant_progress progress,
      public.homework_assignment_revisions revision,
      public.homework_assignments assignment
    where answer.participant_progress_id = progress.id
      and progress.assignment_revision_id = revision.id
      and revision.homework_assignment_id = assignment.id
      and assignment.counseling_case_id = case_id;
    delete from public.homework_participant_progress progress
    using public.homework_assignment_revisions revision,
      public.homework_assignments assignment
    where progress.assignment_revision_id = revision.id
      and revision.homework_assignment_id = assignment.id
      and assignment.counseling_case_id = case_id;
    delete from public.homework_audit_events event
    using public.homework_assignments assignment
    where event.homework_assignment_id = assignment.id
      and assignment.counseling_case_id = case_id;

    delete from public.audit_events event
    where event.entity_type = 'case_session'
      and event.entity_id in (
        select session_row.id from public.case_sessions session_row
        where session_row.counseling_case_id = case_id
      );
    delete from public.case_sessions session_row
    where session_row.counseling_case_id = case_id;
    delete from public.homework_assignment_revisions revision
    using public.homework_assignments assignment
    where revision.homework_assignment_id = assignment.id
      and assignment.counseling_case_id = case_id;
    delete from public.homework_assignments assignment
    where assignment.counseling_case_id = case_id;
  end loop;

  perform set_config('app.dev_reset_counseling_case_id', '', true);
  perform set_config('app.dev_reset_verifier_cleanup_case_id', '', true);
  delete from public.supervision_assignments where id = any(supervision_ids);
  delete from public.case_assignments where counseling_case_id = any(case_ids) or assigned_group_id = any(group_ids);
  delete from public.case_status_history where counseling_case_id = any(case_ids);
  delete from public.audit_events where entity_type = 'counseling_case' and entity_id = any(case_ids);
  delete from public.counseling_cases where id = any(case_ids);

  foreach notification_recipient_id in array notification_recipient_ids loop
    perform private.send_people_realtime_signal(
      'people:notification:' || notification_recipient_id::text,
      'in_app_notification_changed'
    );
  end loop;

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

commit;
