-- Replace only the Intake resend claim helper. The variables use a v_ prefix
-- and every notification_deliveries column remains qualified by its alias so
-- PL/pgSQL cannot confuse a variable with a same-named table column.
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
  v_actor uuid := auth.uid();
  v_request public.intake_requests%rowtype;
  v_recipient_email text;
  v_recipient_first_name text;
  v_recipient_profile_id uuid;
  v_template_key text;
  v_recipient_key text;
  v_previous_delivery public.notification_deliveries%rowtype;
  v_next_attempt integer;
  v_new_delivery_id uuid;
begin
  if v_actor is null or not private.current_user_can_manage_intake(target_request_id) then
    raise exception 'Not authorized to manage this Intake Request';
  end if;

  if target_recipient_kind is null or target_recipient_kind not in ('requester', 'partner', 'staff') then
    raise exception 'Invalid Intake notification recipient';
  end if;
  if (target_recipient_kind = 'staff') <> (target_staff_profile_id is not null) then
    raise exception 'Invalid Intake notification recipient';
  end if;

  select intake_row.* into v_request
  from public.intake_requests as intake_row
  where intake_row.id = target_request_id;
  if not found then raise exception 'Intake Request not found'; end if;

  if target_recipient_kind in ('requester', 'partner') then
    select pg_catalog.lower(pg_catalog.btrim(person.email)), person.first_name
      into v_recipient_email, v_recipient_first_name
    from public.intake_request_people as person
    where person.intake_request_id = target_request_id
      and person.person_position = target_recipient_kind::public.intake_request_person_position;
    v_recipient_profile_id := null;
    v_template_key := 'intake_submitted_couple_email';
    v_recipient_key := target_recipient_kind;
  else
    select pg_catalog.lower(pg_catalog.btrim(profile.email)), profile.first_name
      into v_recipient_email, v_recipient_first_name
    from public.profiles as profile
    where profile.id = target_staff_profile_id
      and profile.status = 'active'
      and profile.email is not null
      and (
        exists (
          select 1 from public.profile_roles as profile_role
          where profile_role.profile_id = profile.id
            and profile_role.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
        )
        or (
          v_request.campus_id is not null
          and exists (
            select 1 from public.profile_roles as campus_role
            join public.campus_lead_assignments as campus_scope on campus_scope.profile_id = campus_role.profile_id
            where campus_role.profile_id = profile.id
              and campus_role.role = 'campus_lead'::public.app_role
              and campus_scope.campus_id = v_request.campus_id
              and campus_scope.ended_at is null
          )
        )
      );
    if not found then raise exception 'Intake notification recipient is no longer eligible'; end if;
    v_recipient_profile_id := target_staff_profile_id;
    v_template_key := 'intake_submitted_admin_email';
    v_recipient_key := 'staff:' || target_staff_profile_id::text;
  end if;

  if v_recipient_email is null or v_recipient_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Intake notification recipient email is missing or invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(target_request_id::text || ':' || v_recipient_key, 0)
  );

  select delivery.* into v_previous_delivery
  from public.notification_deliveries as delivery
  where delivery.event_type = 'intake.submitted'
    and delivery.related_entity_type = 'intake_request'
    and delivery.related_entity_id = target_request_id
    and delivery.template_key = v_template_key
    and (
      (target_recipient_kind = 'staff' and delivery.recipient_profile_id = v_recipient_profile_id)
      or (target_recipient_kind in ('requester', 'partner') and delivery.recipient_profile_id is null and delivery.recipient_email = v_recipient_email)
    )
  order by delivery.created_at desc, delivery.attempt_number desc
  limit 1;

  if found and (v_previous_delivery.status = 'pending' or v_previous_delivery.created_at > pg_catalog.now() - interval '30 seconds') then
    return pg_catalog.jsonb_build_object('created', false, 'reason', case when v_previous_delivery.status = 'pending' then 'pending' else 'recent' end);
  end if;

  select coalesce(pg_catalog.max(delivery.attempt_number), 0) + 1
    into v_next_attempt
  from public.notification_deliveries as delivery
  where delivery.event_type = 'intake.submitted'
    and delivery.related_entity_type = 'intake_request'
    and delivery.related_entity_id = target_request_id
    and delivery.template_key = v_template_key
    and (
      (target_recipient_kind = 'staff' and delivery.recipient_profile_id = v_recipient_profile_id)
      or (target_recipient_kind in ('requester', 'partner') and delivery.recipient_profile_id is null and delivery.recipient_email = v_recipient_email)
    );

  insert into public.notification_deliveries as inserted_delivery (
    event_type, related_entity_type, related_entity_id, template_key, channel,
    recipient_profile_id, recipient_email, status, attempt_number,
    resend_of_delivery_id, delivery_key
  ) values (
    'intake.submitted', 'intake_request', target_request_id, v_template_key, 'email',
    v_recipient_profile_id, v_recipient_email, 'pending', v_next_attempt,
    v_previous_delivery.id,
    'intake-resend:' || target_request_id::text || ':' || v_recipient_key || ':' || v_next_attempt::text
  ) returning inserted_delivery.id into v_new_delivery_id;

  return pg_catalog.jsonb_build_object(
    'created', true,
    'delivery_id', v_new_delivery_id,
    'recipient_kind', target_recipient_kind,
    'recipient_email', v_recipient_email,
    'first_name', v_recipient_first_name,
    'attempt_number', v_next_attempt
  );
end;
$$;
