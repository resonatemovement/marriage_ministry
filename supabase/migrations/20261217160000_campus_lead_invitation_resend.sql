-- Campus Leads may resend an existing pending invitation only for an eligible
-- Couple/Coach/Counselor target in a campus they oversee. No invitation,
-- profile, membership, or role creation/deletion permissions are added.
create or replace function private.can_manage_campus_lead_invitation(target_invitation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private, auth
as $$
  select auth.uid() is not null
    and private.current_user_has_role(array['campus_lead']::public.app_role[])
    and exists (
      select 1
      from public.invitations invitation
      join public.groups target_group on target_group.id = invitation.group_id
      join public.campuses campus on campus.id = invitation.campus_id and campus.active
      where invitation.id = target_invitation_id
        and invitation.status = 'pending'
        and invitation.intended_role in ('couple', 'coach', 'counselor')
        and target_group.active
        and target_group.campus_id = invitation.campus_id
        and target_group.group_type::text = case invitation.intended_role
          when 'couple' then 'couple'
          when 'coach' then 'coach_team'
          when 'counselor' then 'counselor_team'
        end
        and private.current_user_oversees_campus(invitation.campus_id)
        and (invitation.auth_user_id is null or (
          exists (select 1 from auth.users target_auth
            where target_auth.id = invitation.auth_user_id
              and lower(target_auth.email) = lower(invitation.email))
          and not exists (select 1 from public.profiles target_profile
            where target_profile.id = invitation.auth_user_id
              and (target_profile.status <> 'invited'
                or lower(target_profile.email) <> lower(invitation.email)
                or target_profile.campus_id is distinct from invitation.campus_id))
          and not exists (select 1 from public.profile_roles target_role
            where target_role.profile_id = invitation.auth_user_id
              and target_role.role::text <> invitation.intended_role::text)
          and not exists (select 1 from public.group_members target_member
            where target_member.profile_id = invitation.auth_user_id
              and target_member.ended_at is null
              and target_member.group_id <> invitation.group_id)
          and (select count(*) from public.group_members target_member
            where target_member.profile_id = invitation.auth_user_id
              and target_member.ended_at is null) <= 1
        ))
    );
$$;
revoke all on function private.can_manage_campus_lead_invitation(uuid) from public, anon;

create or replace function public.get_campus_lead_invitation_for_resend(target_invitation_id uuid)
returns table(id uuid, email text, first_name text, last_name text, status text, group_id uuid,
  campus_id uuid, intended_role text, auth_user_id uuid)
language plpgsql
stable
security definer
set search_path = public, auth, private
as $$
begin
  if not private.can_manage_campus_lead_invitation(target_invitation_id) then
    raise exception 'Not authorized to resend this invitation';
  end if;
  return query
  select invitation.id, invitation.email, invitation.first_name, invitation.last_name,
    invitation.status::text, invitation.group_id, invitation.campus_id,
    invitation.intended_role::text, invitation.auth_user_id
  from public.invitations invitation
  where invitation.id = target_invitation_id and invitation.status = 'pending';
end;
$$;

create or replace function public.get_campus_lead_pending_group_invitations(target_group_id uuid)
returns table(invitation_id uuid, first_name text, last_name text, email text, status text,
  last_delivery_succeeded_at timestamptz, delivery_error_category text)
language plpgsql
stable
security definer
set search_path = public, private, auth
as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead']::public.app_role[])
    or not exists (select 1 from public.groups target_group join public.campuses campus on campus.id = target_group.campus_id and campus.active
      where target_group.id = target_group_id and target_group.active
        and target_group.group_type in ('couple', 'coach_team', 'counselor_team')
        and private.current_user_oversees_campus(target_group.campus_id)) then
    raise exception 'Not authorized to view pending invitations';
  end if;
  return query
  select invitation.id, invitation.first_name, invitation.last_name, invitation.email,
    invitation.status::text, invitation.last_delivery_succeeded_at, invitation.delivery_error_category
  from public.invitations invitation
  join public.groups target_group on target_group.id = invitation.group_id
  where invitation.group_id = target_group_id and invitation.status = 'pending'
    and private.can_manage_campus_lead_invitation(invitation.id)
  order by invitation.first_name, invitation.last_name, invitation.id;
end;
$$;

create or replace function public.record_campus_lead_invitation_auth_identity(target_invitation_id uuid, target_auth_user_id uuid)
returns void language plpgsql security definer set search_path = public, auth, private as $$
declare target_email text;
begin
  if not private.can_manage_campus_lead_invitation(target_invitation_id) then raise exception 'Not authorized'; end if;
  select email into target_email from public.invitations where id = target_invitation_id and status = 'pending' for update;
  if not exists (select 1 from auth.users where id = target_auth_user_id and lower(email) = lower(target_email)) then raise exception 'Auth identity does not match invitation'; end if;
  update public.invitations set auth_user_id = target_auth_user_id where id = target_invitation_id and status = 'pending';
  if not found then raise exception 'Pending invitation not found'; end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (auth.uid(), 'invitation.auth_identity_created', 'invitation', target_invitation_id, '{}'::jsonb);
end;
$$;

create or replace function public.record_campus_lead_invitation_delivery(target_invitation_id uuid, target_auth_user_id uuid, succeeded boolean, failure_category text)
returns void language plpgsql security definer set search_path = public, auth, private as $$
declare target_email text;
begin
  if not private.can_manage_campus_lead_invitation(target_invitation_id) then raise exception 'Not authorized'; end if;
  select email into target_email from public.invitations where id = target_invitation_id and status = 'pending' for update;
  if target_auth_user_id is not null and not exists (select 1 from auth.users where id = target_auth_user_id and lower(email) = lower(target_email)) then raise exception 'Auth identity does not match invitation'; end if;
  update public.invitations set last_delivery_attempt_at = now(),
    delivery_attempt_count = delivery_attempt_count + 1,
    last_delivery_succeeded_at = case when succeeded then now() else last_delivery_succeeded_at end,
    auth_user_id = case when succeeded then coalesce(target_auth_user_id, auth_user_id) else auth_user_id end,
    delivery_error_category = case when succeeded then null else failure_category end
  where id = target_invitation_id and status = 'pending';
  if not found then raise exception 'Pending invitation not found'; end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (auth.uid(), case when succeeded then 'invitation.sent' else 'invitation.delivery_failed' end, 'invitation', target_invitation_id,
    jsonb_build_object('failure_category', failure_category));
end;
$$;

create or replace function public.record_campus_lead_invitation_resend(target_invitation_id uuid)
returns void language plpgsql security definer set search_path = public, private, auth as $$
begin
  if not private.can_manage_campus_lead_invitation(target_invitation_id) then raise exception 'Not authorized'; end if;
  update public.invitations set last_sent_at = now(), resend_count = resend_count + 1
  where id = target_invitation_id and status = 'pending';
  if not found then raise exception 'Pending invitation not found'; end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (auth.uid(), 'invitation.resent', 'invitation', target_invitation_id, '{}'::jsonb);
end;
$$;

revoke all on function public.get_campus_lead_invitation_for_resend(uuid) from public, anon;
revoke all on function public.get_campus_lead_pending_group_invitations(uuid) from public, anon;
revoke all on function public.record_campus_lead_invitation_auth_identity(uuid, uuid) from public, anon;
revoke all on function public.record_campus_lead_invitation_delivery(uuid, uuid, boolean, text) from public, anon;
revoke all on function public.record_campus_lead_invitation_resend(uuid) from public, anon;
grant execute on function public.get_campus_lead_invitation_for_resend(uuid) to authenticated;
grant execute on function public.get_campus_lead_pending_group_invitations(uuid) to authenticated;
grant execute on function public.record_campus_lead_invitation_auth_identity(uuid, uuid) to authenticated;
grant execute on function public.record_campus_lead_invitation_delivery(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.record_campus_lead_invitation_resend(uuid) to authenticated;
