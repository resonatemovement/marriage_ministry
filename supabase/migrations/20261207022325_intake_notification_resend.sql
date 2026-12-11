-- Claims an Intake email attempt under the caller's existing Intake scope.
-- The advisory transaction lock serializes duplicate claims for this recipient;
-- no transaction remains open during the external provider request.
create or replace function private.claim_intake_notification_resend(
  target_request_id uuid,
  target_recipient_kind text,
  target_staff_profile_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  request_row public.intake_requests%rowtype;
  recipient_email text;
  recipient_first_name text;
  recipient_profile_id uuid;
  template_key text;
  recipient_key text;
  previous_delivery public.notification_deliveries%rowtype;
  next_attempt integer;
  new_delivery_id uuid;
begin
  if actor is null or not private.current_user_can_manage_intake(target_request_id) then
    raise exception 'Not authorized to manage this Intake Request';
  end if;

  if target_recipient_kind is null or target_recipient_kind not in ('requester', 'partner', 'staff') then
    raise exception 'Invalid Intake notification recipient';
  end if;
  if (target_recipient_kind = 'staff') <> (target_staff_profile_id is not null) then
    raise exception 'Invalid Intake notification recipient';
  end if;

  select * into request_row
  from public.intake_requests request
  where request.id = target_request_id;
  if not found then raise exception 'Intake Request not found'; end if;

  if target_recipient_kind in ('requester', 'partner') then
    select pg_catalog.lower(pg_catalog.btrim(person.email)), person.first_name
      into recipient_email, recipient_first_name
    from public.intake_request_people person
    where person.intake_request_id = target_request_id
      and person.person_position = target_recipient_kind::public.intake_request_person_position;
    recipient_profile_id := null;
    template_key := 'intake_submitted_couple_email';
    recipient_key := target_recipient_kind;
  else
    select pg_catalog.lower(pg_catalog.btrim(profile.email)), profile.first_name
      into recipient_email, recipient_first_name
    from public.profiles profile
    where profile.id = target_staff_profile_id
      and profile.status = 'active'
      and profile.email is not null
      and (
        exists (
          select 1 from public.profile_roles role
          where role.profile_id = profile.id
            and role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
        )
        or (
          request_row.campus_id is not null
          and exists (
            select 1 from public.profile_roles role
            join public.campus_lead_assignments scope on scope.profile_id = role.profile_id
            where role.profile_id = profile.id
              and role.role = 'campus_lead'::public.app_role
              and scope.campus_id = request_row.campus_id
              and scope.ended_at is null
          )
        )
      );
    if not found then raise exception 'Intake notification recipient is no longer eligible'; end if;
    recipient_profile_id := target_staff_profile_id;
    template_key := 'intake_submitted_admin_email';
    recipient_key := 'staff:' || target_staff_profile_id::text;
  end if;

  if recipient_email is null or recipient_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Intake notification recipient email is missing or invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_request_id::text || ':' || recipient_key, 0)
  );

  select * into previous_delivery
  from public.notification_deliveries delivery
  where delivery.event_type = 'intake.submitted'
    and delivery.related_entity_type = 'intake_request'
    and delivery.related_entity_id = target_request_id
    and delivery.template_key = template_key
    and (
      (target_recipient_kind = 'staff' and delivery.recipient_profile_id = recipient_profile_id)
      or (target_recipient_kind in ('requester', 'partner') and delivery.recipient_profile_id is null and delivery.recipient_email = recipient_email)
    )
  order by delivery.created_at desc, delivery.attempt_number desc
  limit 1;

  if found and (previous_delivery.status = 'pending' or previous_delivery.created_at > pg_catalog.now() - interval '30 seconds') then
    return pg_catalog.jsonb_build_object('created', false, 'reason', case when previous_delivery.status = 'pending' then 'pending' else 'recent' end);
  end if;

  select coalesce(pg_catalog.max(delivery.attempt_number), 0) + 1
    into next_attempt
  from public.notification_deliveries delivery
  where delivery.event_type = 'intake.submitted'
    and delivery.related_entity_type = 'intake_request'
    and delivery.related_entity_id = target_request_id
    and delivery.template_key = template_key
    and (
      (target_recipient_kind = 'staff' and delivery.recipient_profile_id = recipient_profile_id)
      or (target_recipient_kind in ('requester', 'partner') and delivery.recipient_profile_id is null and delivery.recipient_email = recipient_email)
    );

  insert into public.notification_deliveries (
    event_type, related_entity_type, related_entity_id, template_key, channel,
    recipient_profile_id, recipient_email, status, attempt_number,
    resend_of_delivery_id, delivery_key
  ) values (
    'intake.submitted', 'intake_request', target_request_id, template_key, 'email',
    recipient_profile_id, recipient_email, 'pending', next_attempt,
    previous_delivery.id,
    'intake-resend:' || target_request_id::text || ':' || recipient_key || ':' || next_attempt::text
  ) returning id into new_delivery_id;

  return pg_catalog.jsonb_build_object(
    'created', true,
    'delivery_id', new_delivery_id,
    'recipient_kind', target_recipient_kind,
    'recipient_email', recipient_email,
    'first_name', recipient_first_name,
    'attempt_number', next_attempt
  );
end;
$$;

revoke all on function private.claim_intake_notification_resend(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.claim_intake_notification_resend(uuid, text, uuid) to authenticated;

-- PostgREST exposes public RPCs; this invoker wrapper only delegates to the
-- private function, whose actor and Intake-scope checks are authoritative.
create or replace function public.claim_intake_notification_resend(
  target_request_id uuid,
  target_recipient_kind text,
  target_staff_profile_id uuid default null
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.claim_intake_notification_resend(target_request_id, target_recipient_kind, target_staff_profile_id);
$$;

revoke all on function public.claim_intake_notification_resend(uuid, text, uuid) from public, anon, service_role;
grant execute on function public.claim_intake_notification_resend(uuid, text, uuid) to authenticated;

-- Intake resend messages carry their delivery UUID as a signed Resend tag. This
-- narrow service-only RPC correlates those events without altering the existing
-- meeting-notification webhook contract.
create or replace function public.record_intake_notification_webhook(
  target_provider_event_id text,
  target_event_type text,
  target_provider_message_id text,
  target_occurred_at timestamptz,
  target_failure_message text,
  target_delivery_id uuid,
  target_provider_recipient text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  matched_delivery_id uuid;
  next_status text;
  event_time timestamptz := coalesce(target_occurred_at, pg_catalog.now());
begin
  if target_provider_event_id is null or pg_catalog.btrim(target_provider_event_id) = '' then
    raise exception 'Webhook event identity is required';
  end if;
  if target_event_type not in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.failed', 'email.bounced', 'email.complained', 'email.suppressed') then
    return false;
  end if;

  select delivery.id into matched_delivery_id
  from public.notification_deliveries delivery
  where delivery.id = target_delivery_id
    and delivery.event_type = 'intake.submitted'
    and delivery.related_entity_type = 'intake_request'
    and delivery.recipient_email = pg_catalog.lower(pg_catalog.btrim(target_provider_recipient))
    and (delivery.provider_message_id is null or delivery.provider_message_id = target_provider_message_id)
  for update;

  insert into public.notification_webhook_events(provider_event_id, delivery_id, event_type)
  values(target_provider_event_id, matched_delivery_id, target_event_type)
  on conflict (provider_event_id) do nothing;
  if not found then return false; end if;
  if matched_delivery_id is null then return true; end if;

  next_status := case target_event_type
    when 'email.sent' then 'sent'
    when 'email.delivered' then 'delivered'
    when 'email.delivery_delayed' then 'delayed'
    when 'email.failed' then 'failed'
    when 'email.bounced' then 'bounced'
    when 'email.complained' then 'complained'
    when 'email.suppressed' then 'suppressed'
    else null
  end;

  update public.notification_deliveries set
    provider_message_id = coalesce(provider_message_id, target_provider_message_id),
    status = case
      when status in ('bounced', 'complained', 'suppressed') then status
      when status = 'delivered' and next_status in ('sent', 'delayed', 'failed') then status
      else next_status
    end,
    sent_at = case when next_status in ('sent', 'delivered') then coalesce(sent_at, event_time) else sent_at end,
    delivered_at = case when next_status = 'delivered' then coalesce(delivered_at, event_time) else delivered_at end,
    delayed_at = case when next_status = 'delayed' then event_time else delayed_at end,
    failed_at = case when next_status = 'failed' then event_time else failed_at end,
    bounced_at = case when next_status = 'bounced' then event_time else bounced_at end,
    complained_at = case when next_status = 'complained' then event_time else complained_at end,
    suppressed_at = case when next_status = 'suppressed' then event_time else suppressed_at end,
    error_category = case when next_status in ('failed', 'bounced', 'complained', 'suppressed') and target_failure_message is not null then 'provider_event' else error_category end,
    error_message = case when next_status in ('failed', 'bounced', 'complained', 'suppressed') and target_failure_message is not null then pg_catalog.left(target_failure_message, 500) else error_message end,
    last_provider_event_at = greatest(coalesce(last_provider_event_at, event_time), event_time)
  where id = matched_delivery_id;
  return true;
end;
$$;

revoke all on function public.record_intake_notification_webhook(text, text, text, timestamptz, text, uuid, text) from public, anon, authenticated;
grant execute on function public.record_intake_notification_webhook(text, text, text, timestamptz, text, uuid, text) to service_role;
