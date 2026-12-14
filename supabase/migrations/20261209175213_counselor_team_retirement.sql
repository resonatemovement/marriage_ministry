-- Non-destructive Counselor team retirement. Apply only after explicit approval.
create or replace function public.retire_counselor_team(target_group_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target public.groups%rowtype;
begin
  if actor is null
    or not exists (select 1 from public.profiles p where p.id = actor and p.status = 'active')
    or not private.current_user_has_role(array['super_admin']::public.app_role[]) then
    raise exception 'Only an active Super Admin may retire Counselor teams';
  end if;

  select * into target from public.groups where id = target_group_id for update;
  if not found or target.group_type <> 'counselor_team' then
    raise exception 'Counselor team not found';
  end if;
  if not target.active then raise exception 'Counselor team is already retired'; end if;

  -- Serialize with membership and assignment insert/update guards below.
  perform pg_advisory_xact_lock(hashtextextended(target_group_id::text, 0));

  if exists (select 1 from public.case_assignments where assigned_group_id = target_group_id and ended_at is null) then
    raise exception 'Team has active case assignments';
  end if;
  if exists (select 1 from public.invitations where group_id = target_group_id and status = 'pending') then
    raise exception 'Team has pending invitations';
  end if;
  if exists (select 1 from public.homework_completion_notifications where recipient_group_id = target_group_id and status in ('pending','processing','retry','queued','claimed'))
    or exists (select 1 from public.homework_completion_notification_deliveries where recipient_group_id = target_group_id and status in ('pending','processing','retry','queued','claimed')) then
    raise exception 'Team has pending notification workflows';
  end if;
  if exists (select 1 from public.supervision_assignments where counselor_group_id = target_group_id and ended_at is null)
    or exists (select 1 from public.campus_lead_counselor_assignments where counselor_group_id = target_group_id and ended_at is null) then
    raise exception 'Team has active supervision or oversight assignments';
  end if;

  update public.groups set active = false, updated_at = clock_timestamp() where id = target_group_id;
  update public.group_members set ended_at = clock_timestamp() where group_id = target_group_id and ended_at is null;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
    values(actor,'team.retired','group',target_group_id,jsonb_build_object('group_type','counselor_team','team_name',target.name));
  return true;
end;
$$;
revoke all on function public.retire_counselor_team(uuid) from public, anon;
grant execute on function public.retire_counselor_team(uuid) to authenticated;

create or replace function private.guard_active_counselor_team_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_group uuid;
begin
  if (tg_table_name = 'group_members' and new.ended_at is not null)
    or (tg_table_name = 'case_assignments' and new.ended_at is not null) then
    return new;
  end if;
  target_group := case when tg_table_name = 'group_members' then new.group_id else new.assigned_group_id end;
  if target_group is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_group::text, 0));
  if exists (select 1 from public.groups where id = target_group and group_type = 'counselor_team' and not active) then
    raise exception 'Retired Counselor teams cannot receive memberships or assignments';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_active_counselor_team_reference() from public, anon, authenticated;
drop trigger if exists guard_active_counselor_membership on public.group_members;
create trigger guard_active_counselor_membership before insert or update of group_id, profile_id, ended_at on public.group_members for each row execute function private.guard_active_counselor_team_reference();
drop trigger if exists guard_active_counselor_assignment on public.case_assignments;
create trigger guard_active_counselor_assignment before insert or update of assigned_group_id, ended_at on public.case_assignments for each row execute function private.guard_active_counselor_team_reference();
