-- Campus Leads may read lifecycle status for invitations tied to an Intake
-- Request they can manage. This does not grant invitations-table access.
create or replace function public.get_campus_lead_intake_couple_invitation_statuses(target_request_id uuid)
returns table(invitation_id uuid, email text, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not private.current_user_has_role(array['campus_lead']::public.app_role[])
    or not private.current_user_can_manage_intake(target_request_id) then
    raise exception 'Not authorized to view Couple invitation statuses';
  end if;

  return query
  select invitation.id, invitation.email, invitation.status::text
  from public.intake_requests request
  join public.groups invited_group
    on invited_group.id = request.invited_group_id
   and invited_group.group_type = 'couple'::public.group_type
   and invited_group.campus_id = request.campus_id
  join public.invitations invitation
    on invitation.group_id = invited_group.id
   and invitation.intended_role = 'couple'::public.app_role
  where request.id = target_request_id
    and request.invited_group_id is not null
    and exists (
      select 1
      from public.intake_request_people person
      where person.intake_request_id = request.id
        and lower(btrim(person.email)) = lower(btrim(invitation.email))
    )
  order by invitation.created_at, invitation.id;
end;
$$;

revoke all on function public.get_campus_lead_intake_couple_invitation_statuses(uuid) from public, anon;
grant execute on function public.get_campus_lead_intake_couple_invitation_statuses(uuid) to authenticated;
