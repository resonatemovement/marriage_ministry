-- Manual reminders have a profile identity; Intake-cycle delivery history remains intact.
create table public.manual_onboarding_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  requested_by uuid not null references public.profiles(id),
  recipient_email text not null,
  state text not null default 'queued' check (state in ('queued','processing','sent','failed','uncertain','skipped')),
  claim_token uuid,
  claimed_at timestamptz,
  provider_message_id text,
  sent_at timestamptz,
  finished_at timestamptz,
  error_category text,
  created_at timestamptz not null default now(),
  check (recipient_email = lower(btrim(recipient_email)) and recipient_email <> ''),
  check ((state = 'queued' and claimed_at is null and finished_at is null)
    or (state = 'processing' and claim_token is not null and claimed_at is not null and finished_at is null)
    or (state = 'sent' and sent_at is not null and finished_at is not null)
    or (state in ('failed','uncertain','skipped') and finished_at is not null))
);
create unique index manual_onboarding_reminder_one_open_per_profile
  on public.manual_onboarding_reminder_deliveries(profile_id) where state in ('queued','processing');
create index manual_onboarding_reminder_history
  on public.manual_onboarding_reminder_deliveries(profile_id,created_at desc);
alter table public.manual_onboarding_reminder_deliveries enable row level security;
revoke all on public.manual_onboarding_reminder_deliveries from public, anon, authenticated;
grant all on public.manual_onboarding_reminder_deliveries to service_role;

create function public.request_manual_onboarding_reminder(target_profile_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target public.profiles%rowtype; created uuid; last_attempt timestamptz;
begin
  select * into target from public.profiles where id = target_profile_id for update;
  if not found or not private.can_manage_onboarding_recovery(target)
    or target.status <> 'onboarding' or target.onboarding_completed_at is not null
    or btrim(coalesce(target.email,'')) = '' then raise exception 'Not authorized or onboarding is complete'; end if;
  select max(attempt_at) into last_attempt from (
    select created_at as attempt_at from public.manual_onboarding_reminder_deliveries where profile_id = target_profile_id
    union all
    select created_at from public.onboarding_reminder_deliveries where recipient_profile_id = target_profile_id
  ) attempts;
  if last_attempt > clock_timestamp() - interval '24 hours' then raise exception 'Reminder cooldown is active'; end if;
  insert into public.manual_onboarding_reminder_deliveries(profile_id,requested_by,recipient_email)
  values (target_profile_id,auth.uid(),lower(btrim(target.email))) returning id into created;
  return created;
end; $$;

create function public.get_manual_onboarding_reminder_status(target_profile_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare target public.profiles%rowtype;
begin
  select * into target from public.profiles where id = target_profile_id;
  if not found or not private.can_manage_onboarding_recovery(target) then raise exception 'Not authorized'; end if;
  return (select jsonb_build_object('state', d.state,
      'lastSentAt', (select max(sent_at) from public.manual_onboarding_reminder_deliveries where profile_id=target_profile_id),
      'requestedAt', d.created_at)
    from public.manual_onboarding_reminder_deliveries d where d.profile_id = target_profile_id
    order by d.created_at desc limit 1);
end; $$;

create function public.claim_manual_onboarding_reminders(allowed_recipients text[], claim_limit integer default 50)
returns table(delivery_id uuid, claim_token uuid, recipient_email text)
language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  if claim_limit not between 1 and 100 then raise exception 'Invalid claim limit'; end if;
  update public.manual_onboarding_reminder_deliveries d set state='uncertain',finished_at=clock_timestamp(),error_category='worker_lost'
  where d.state='processing' and d.claimed_at < clock_timestamp()-interval '15 minutes';
  return query with selected as (
    select d.id from public.manual_onboarding_reminder_deliveries d
    join public.profiles p on p.id=d.profile_id
    where d.state='queued' and p.status='onboarding' and p.onboarding_completed_at is null
      and lower(p.email)=d.recipient_email
      and d.recipient_email=any(allowed_recipients)
    order by d.created_at for update of d skip locked limit claim_limit
  ) update public.manual_onboarding_reminder_deliveries d
    set state='processing',claim_token=gen_random_uuid(),claimed_at=clock_timestamp()
    from selected where d.id=selected.id
    returning d.id,d.claim_token,d.recipient_email;
end; $$;

create function public.authorize_manual_onboarding_reminder(target_delivery_id uuid,target_claim_token uuid,allowed_recipients text[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare d public.manual_onboarding_reminder_deliveries%rowtype;
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  select * into d from public.manual_onboarding_reminder_deliveries where id=target_delivery_id and claim_token=target_claim_token and state='processing' for update;
  if not found then return false; end if;
  if exists(select 1 from public.profiles p where p.id=d.profile_id and p.status='onboarding' and p.onboarding_completed_at is null and lower(p.email)=d.recipient_email)
    and d.recipient_email=any(allowed_recipients) then return true; end if;
  update public.manual_onboarding_reminder_deliveries set state='skipped',finished_at=clock_timestamp(),error_category='eligibility_changed' where id=d.id;
  return false;
end; $$;

create function public.finish_manual_onboarding_reminder(target_delivery_id uuid,target_claim_token uuid,next_state text,next_provider_message_id text default null,next_error_category text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  if next_state not in ('sent','failed','uncertain') then raise exception 'Invalid delivery state'; end if;
  update public.manual_onboarding_reminder_deliveries set state=next_state,finished_at=clock_timestamp(),
    sent_at=case when next_state='sent' then clock_timestamp() end,
    provider_message_id=next_provider_message_id,error_category=next_error_category
  where id=target_delivery_id and claim_token=target_claim_token and state='processing';
  return found;
end; $$;

create function private.cancel_queued_manual_onboarding_reminders()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.onboarding_completed_at is not null and old.onboarding_completed_at is null then
    update public.manual_onboarding_reminder_deliveries set state='skipped',finished_at=clock_timestamp(),error_category='onboarding_complete'
    where profile_id=new.id and state='queued';
  end if;
  return new;
end; $$;
create trigger cancel_queued_manual_onboarding_reminders after update of onboarding_completed_at on public.profiles
  for each row execute function private.cancel_queued_manual_onboarding_reminders();

revoke all on function public.request_manual_onboarding_reminder(uuid),public.get_manual_onboarding_reminder_status(uuid) from public,anon,authenticated;
grant execute on function public.request_manual_onboarding_reminder(uuid),public.get_manual_onboarding_reminder_status(uuid) to authenticated;
revoke all on function public.claim_manual_onboarding_reminders(text[],integer),public.authorize_manual_onboarding_reminder(uuid,uuid,text[]),public.finish_manual_onboarding_reminder(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.claim_manual_onboarding_reminders(text[],integer),public.authorize_manual_onboarding_reminder(uuid,uuid,text[]),public.finish_manual_onboarding_reminder(uuid,uuid,text,text,text) to service_role;

-- Share the cooldown with the existing automated authorization gate.
create or replace function public.authorize_onboarding_reminder_delivery(
  target_delivery_id uuid,
  target_claim_token uuid,
  allowed_recipients text[]
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  delivery public.onboarding_reminder_deliveries%rowtype;
  request public.intake_requests%rowtype;
  invitation public.invitations%rowtype;
  status_entry public.intake_request_status_history%rowtype;
  configured_hours integer;
  normalized_allowlist text[];
  is_eligible boolean := false;
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role' then
    raise exception 'Not authorized';
  end if;

  select coalesce(array_agg(distinct lower(btrim(email))), array[]::text[])
  into normalized_allowlist
  from unnest(coalesce(allowed_recipients, array[]::text[])) as email
  where lower(btrim(email)) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@mailinator\.com$';

  select * into delivery from public.onboarding_reminder_deliveries
  where id = target_delivery_id and claim_token = target_claim_token and state = 'processing'
  for update;
  if not found then return false; end if;

  -- A manual attempt in the shared cooldown blocks the automated send gate.
  if delivery.recipient_profile_id is not null and exists (
    select 1 from public.manual_onboarding_reminder_deliveries manual
    where manual.profile_id = delivery.recipient_profile_id
      and manual.created_at > clock_timestamp() - interval '24 hours'
  ) then
    update public.onboarding_reminder_deliveries
    set state = 'skipped', finished_at = clock_timestamp(),
        error_category = 'manual_reminder_cooldown', error_message = 'Recent manual onboarding reminder.'
    where id = delivery.id and claim_token = target_claim_token and state = 'processing';
    return false;
  end if;

  select * into request from public.intake_requests where id = delivery.intake_request_id;
  select * into invitation from public.invitations where id = delivery.invitation_id;
  select * into status_entry from public.intake_request_status_history
  where id = delivery.invited_status_history_id and intake_request_id = delivery.intake_request_id;
  select intake_invited_onboarding_hours into configured_hours
  from public.global_reminder_settings where id = 'global';

  is_eligible := request.id is not null
    and request.status = 'invited'::public.intake_request_status
    and request.invited_group_id = invitation.group_id
    and status_entry.id is not null
    and status_entry.to_status = 'invited'::public.intake_request_status
    and exists (
      select 1 from public.groups couple
      where couple.id = request.invited_group_id and couple.group_type = 'couple'::public.group_type
    )
    and (
      select count(distinct lower(invitee.email))
      from public.invitations invitee
      where invitee.group_id = request.invited_group_id
        and invitee.intended_role = 'couple'::public.app_role
    ) = 2
    and not exists (
      select 1 from public.intake_request_status_history newer
      where newer.intake_request_id = request.id
        and newer.to_status = 'invited'::public.intake_request_status
        and (newer.changed_at, newer.id) > (status_entry.changed_at, status_entry.id)
    )
    and status_entry.changed_at <= clock_timestamp() - make_interval(hours => configured_hours)
    and invitation.id is not null
    and invitation.intended_role = 'couple'::public.app_role
    and invitation.status in ('pending'::public.invitation_status, 'accepted'::public.invitation_status)
    and coalesce(invitation.last_sent_at, invitation.sent_at) is not null
    and lower(invitation.email) = delivery.recipient_email
    and lower(invitation.email) = any(normalized_allowlist)
    and exists (
      select 1 from public.intake_request_people person
      where person.intake_request_id = request.id
        and lower(person.email) = lower(invitation.email)
    )
    and not exists (
      select 1 from public.profiles profile
      where profile.id = invitation.auth_user_id
        and profile.onboarding_completed_at is not null
    );

  if not is_eligible then
    update public.onboarding_reminder_deliveries set state = 'skipped', finished_at = clock_timestamp(),
      error_category = 'eligibility_changed', error_message = 'Current invitation eligibility no longer matches.'
    where id = delivery.id and claim_token = target_claim_token and state = 'processing';
    return false;
  end if;

  return true;
end;
$$;
