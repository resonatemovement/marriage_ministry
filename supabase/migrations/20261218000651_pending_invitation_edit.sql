-- Reserve one pending invitation while its linked Auth identity is corrected.
-- No Auth credentials or invitation links are stored here.
alter table public.invitations add column gender text check (gender in ('male','female'));
update public.invitations invitation set gender = person.gender::text
from public.intake_requests request join public.intake_request_people person on person.intake_request_id=request.id
where request.invited_group_id=invitation.group_id and lower(person.email)=invitation.email
  and invitation.intended_role='couple' and person.gender in ('male','female');
create table private.pending_invitation_edit_claims (
  invitation_id uuid primary key references public.invitations(id) on delete cascade,
  claim_id uuid not null unique default gen_random_uuid(),
  actor_id uuid not null,
  old_first_name text not null,
  old_last_name text not null,
  old_email text not null,
  old_phone text,
  old_gender text,
  new_first_name text not null,
  new_last_name text not null,
  new_email text not null,
  new_phone text,
  new_gender text,
  auth_user_id uuid,
  created_at timestamptz not null default now()
);
alter table private.pending_invitation_edit_claims enable row level security;
revoke all on private.pending_invitation_edit_claims from public, anon, authenticated;

create or replace function private.reject_acceptance_during_invitation_edit()
returns trigger language plpgsql security definer set search_path = public, private
as $$
begin
  if exists (select 1 from private.pending_invitation_edit_claims where invitation_id = old.id) then
    raise exception 'Invitation details are being updated';
  end if;
  return new;
end;
$$;
create trigger reject_acceptance_during_invitation_edit
before update on public.invitations
for each row execute function private.reject_acceptance_during_invitation_edit();

create or replace function private.can_edit_pending_invitation(target_id uuid)
returns boolean language sql stable security definer set search_path = public, private
as $$
  select auth.uid() is not null and (
    private.current_user_has_role(array['super_admin']::public.app_role[])
    or (private.current_user_has_role(array['admin']::public.app_role[])
      and not exists (select 1 from public.invitations i where i.id = target_id and i.intended_role = 'super_admin'))
    or (private.current_user_has_role(array['campus_lead']::public.app_role[])
      and exists (select 1 from public.invitations i
        join public.groups g on g.id = i.group_id and g.active
        join public.campuses c on c.id = i.campus_id and c.active
        where i.id = target_id and i.status = 'pending' and i.intended_role in ('couple','coach','counselor')
          and (g.campus_id = i.campus_id or (g.group_type = 'couple' and exists (
            select 1 from private.couple_affiliated_campuses(g.id) affiliated where affiliated.campus_id = i.campus_id)))
          and g.group_type::text = case i.intended_role when 'couple' then 'couple' when 'coach' then 'coach_team' when 'counselor' then 'counselor_team' end
          and private.current_user_oversees_campus(i.campus_id)))
  );
$$;
revoke all on function private.can_edit_pending_invitation(uuid) from public, anon, authenticated;

create or replace function public.begin_pending_invitation_edit(
  target_invitation_id uuid, expected_first_name text, expected_last_name text, expected_email text,
  expected_phone text, expected_gender text,
  next_first_name text, next_last_name text, next_email text, next_phone text, next_gender text
) returns jsonb language plpgsql security definer set search_path = public, private, auth
as $$
declare
  invitation public.invitations%rowtype;
  normalized_email text := lower(btrim(next_email));
  first_name text := btrim(next_first_name);
  last_name text := btrim(next_last_name);
  normalized_phone text := nullif(btrim(next_phone),'');
  normalized_gender text := nullif(btrim(next_gender),'');
  claim uuid;
begin
  select * into invitation from public.invitations where id = target_invitation_id for update;
  if not found or invitation.status <> 'pending' or (invitation.expires_at is not null and invitation.expires_at <= now())
    or not private.can_edit_pending_invitation(target_invitation_id) then
    raise exception 'Invitation is unavailable for editing';
  end if;
  if invitation.first_name is distinct from expected_first_name or invitation.last_name is distinct from expected_last_name
    or invitation.email is distinct from lower(btrim(expected_email))
    or invitation.phone is distinct from nullif(btrim(expected_phone),'')
    or invitation.gender is distinct from nullif(btrim(expected_gender),'') then
    raise exception 'Invitation details changed; reload before editing';
  end if;
  if length(first_name) not between 1 and 80 or length(last_name) not between 1 and 80
    or length(normalized_email) not between 3 and 254 or normalized_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter valid names and email';
  end if;
  if (normalized_phone is not null and normalized_phone !~ '^\+1[0-9]{10}$')
    or (normalized_gender is not null and normalized_gender not in ('male','female'))
    or (invitation.intended_role <> 'couple' and normalized_gender is not null) then
    raise exception 'Enter valid phone and gender details';
  end if;
  if first_name = invitation.first_name and last_name = invitation.last_name and normalized_email = invitation.email
    and normalized_phone is not distinct from invitation.phone and normalized_gender is not distinct from invitation.gender then
    raise exception 'Invitation details are unchanged';
  end if;
  if exists (select 1 from public.invitations i where i.id <> invitation.id and i.status = 'pending' and i.email = normalized_email)
    or exists (select 1 from public.profiles p where lower(p.email) = normalized_email and p.id is distinct from invitation.auth_user_id)
    or exists (select 1 from auth.users u where lower(u.email) = normalized_email and u.id is distinct from invitation.auth_user_id) then
    raise exception 'Email already belongs to an account or pending invitation';
  end if;
  if invitation.auth_user_id is not null and (
    not exists (select 1 from auth.users u where u.id = invitation.auth_user_id and lower(u.email) = invitation.email and u.last_sign_in_at is null)
    or exists (select 1 from public.profiles p where p.id = invitation.auth_user_id and
      (p.status <> 'invited' or lower(p.email) <> invitation.email or p.onboarding_completed_at is not null or (p.phone is not null and p.phone is distinct from invitation.phone) or p.photo_path is not null
        or (p.campus_id is not null and p.campus_id <> invitation.campus_id)))
    or exists (select 1 from public.profile_roles r where r.profile_id = invitation.auth_user_id and r.role <> invitation.intended_role)
    or (select count(*) from public.profile_roles r where r.profile_id = invitation.auth_user_id) > 1
    or exists (select 1 from public.group_members m where m.profile_id = invitation.auth_user_id and m.ended_at is null and m.group_id is distinct from invitation.group_id)
    or (select count(*) from public.group_members m where m.profile_id = invitation.auth_user_id and m.ended_at is null) > 1
  ) then
    raise exception 'Invitation identity requires recovery';
  end if;
  insert into private.pending_invitation_edit_claims (
    invitation_id, actor_id, old_first_name, old_last_name, old_email, old_phone, old_gender,
    new_first_name, new_last_name, new_email, new_phone, new_gender, auth_user_id
  ) values (
    invitation.id, auth.uid(), invitation.first_name, invitation.last_name, invitation.email, invitation.phone, invitation.gender,
    first_name, last_name, normalized_email, normalized_phone, normalized_gender, invitation.auth_user_id
  ) returning claim_id into claim;
  return jsonb_build_object('claim_id', claim, 'auth_user_id', invitation.auth_user_id,
    'old_email', invitation.email, 'new_email', normalized_email, 'email_changed', normalized_email <> invitation.email);
end;
$$;
revoke all on function public.begin_pending_invitation_edit(uuid,text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.begin_pending_invitation_edit(uuid,text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.finish_pending_invitation_edit(target_claim_id uuid)
returns jsonb language plpgsql security definer set search_path = public, private, auth
as $$
declare
  claim private.pending_invitation_edit_claims%rowtype;
  invitation public.invitations%rowtype;
begin
  select * into claim from private.pending_invitation_edit_claims where claim_id = target_claim_id for update;
  if not found or claim.actor_id <> auth.uid() then raise exception 'Invitation edit is unavailable'; end if;
  select * into invitation from public.invitations where id = claim.invitation_id for update;
  if invitation.status <> 'pending' or not private.can_edit_pending_invitation(invitation.id)
    or invitation.first_name <> claim.old_first_name or invitation.last_name <> claim.old_last_name
    or invitation.email <> claim.old_email or invitation.phone is distinct from claim.old_phone
    or invitation.gender is distinct from claim.old_gender or invitation.auth_user_id is distinct from claim.auth_user_id then
    raise exception 'Invitation changed during editing';
  end if;
  if claim.auth_user_id is not null and not exists (
    select 1 from auth.users u where u.id = claim.auth_user_id and lower(u.email) = claim.new_email
  ) and claim.new_email <> claim.old_email then
    raise exception 'Auth identity was not updated';
  end if;
  if claim.auth_user_id is not null and claim.new_email = claim.old_email and not exists (
    select 1 from auth.users u where u.id = claim.auth_user_id and lower(u.email) = claim.old_email
  ) then raise exception 'Auth identity changed during editing'; end if;
  if claim.auth_user_id is not null and (
    exists (select 1 from auth.users u where u.id = claim.auth_user_id and u.last_sign_in_at is not null)
    or exists (select 1 from public.profiles p where p.id = claim.auth_user_id and
      (p.status <> 'invited' or lower(p.email) not in (claim.old_email, claim.new_email)
        or p.onboarding_completed_at is not null or (p.phone is not null and p.phone is distinct from claim.old_phone) or p.photo_path is not null))
  ) then raise exception 'Invitation identity requires recovery'; end if;
  delete from private.pending_invitation_edit_claims where claim_id = target_claim_id;
  update public.invitations set first_name = claim.new_first_name, last_name = claim.new_last_name, email = claim.new_email,
    phone = claim.new_phone, gender = claim.new_gender,
    sent_at = case when claim.new_email <> claim.old_email then null else sent_at end,
    last_sent_at = case when claim.new_email <> claim.old_email then null else last_sent_at end,
    last_delivery_succeeded_at = case when claim.new_email <> claim.old_email then null else last_delivery_succeeded_at end,
    delivery_error_category = case when claim.new_email <> claim.old_email then null else delivery_error_category end
    where id = invitation.id;
  if claim.auth_user_id is not null then
    update public.profiles set first_name = claim.new_first_name, last_name = claim.new_last_name, email = claim.new_email,
      phone = claim.new_phone
      where id = claim.auth_user_id and status = 'invited';
  end if;
  if invitation.group_id is not null then
    update public.groups set updated_at = now() where id = invitation.group_id;
  end if;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
  values (auth.uid(), 'invitation.details_updated', 'invitation', invitation.id,
    jsonb_build_object('previous', jsonb_build_object('first_name',claim.old_first_name,'last_name',claim.old_last_name,'email',claim.old_email,'phone',claim.old_phone,'gender',claim.old_gender),
      'next', jsonb_build_object('first_name',claim.new_first_name,'last_name',claim.new_last_name,'email',claim.new_email,'phone',claim.new_phone,'gender',claim.new_gender),
      'changed_at', clock_timestamp(), 'email_changed', claim.new_email <> claim.old_email));
  return jsonb_build_object('invitation_id', invitation.id, 'email_changed', claim.new_email <> claim.old_email,
    'email', claim.new_email, 'name', concat_ws(' ',claim.new_first_name,claim.new_last_name));
end;
$$;
revoke all on function public.finish_pending_invitation_edit(uuid) from public, anon;
grant execute on function public.finish_pending_invitation_edit(uuid) to authenticated;

create or replace function public.cancel_pending_invitation_edit(target_claim_id uuid)
returns void language plpgsql security definer set search_path = public, private
as $$
begin
  delete from private.pending_invitation_edit_claims claim where claim.claim_id = target_claim_id and claim.actor_id = auth.uid()
    and (claim.old_email = claim.new_email or claim.auth_user_id is null or exists (
      select 1 from auth.users u where u.id = claim.auth_user_id and lower(u.email) = claim.old_email
    ));
  if not found then raise exception 'Invitation edit requires recovery'; end if;
end;
$$;
revoke all on function public.cancel_pending_invitation_edit(uuid) from public, anon;
grant execute on function public.cancel_pending_invitation_edit(uuid) to authenticated;
