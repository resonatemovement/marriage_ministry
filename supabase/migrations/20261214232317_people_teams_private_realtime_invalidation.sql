-- Private, payload-minimal invalidation for People & Teams. The application
-- always reloads authorized state through its server components.
begin;

create or replace function private.send_people_realtime_signal(
  target_topic text,
  target_event text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    payload => jsonb_build_object('changed', true),
    event => target_event,
    topic => target_topic,
    private => true
  );
exception when others then
  -- Realtime is best-effort; a missing daily partition or service issue must
  -- never prevent invitation, onboarding, assignment, or retirement writes.
  raise warning 'People & Teams Realtime signal was not queued (SQLSTATE %).', sqlstate;
end;
$$;

create or replace function private.broadcast_people_team_invalidation(
  target_group_id uuid,
  target_group_type public.group_type,
  target_campus_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if target_group_id is null then return; end if;

  perform private.send_people_realtime_signal(
    'people:admin', 'people_teams_invalidated'
  );

  if target_group_type in ('campus_lead_team', 'coach_team', 'counselor_team') then
    perform private.send_people_realtime_signal(
      'people:team:' || target_group_id::text,
      'people_teams_invalidated'
    );
  end if;

  if target_campus_id is not null then
    perform private.send_people_realtime_signal(
      'people:campus:' || target_campus_id::text,
      'people_teams_invalidated'
    );
  end if;
end;
$$;

create or replace function private.broadcast_people_eligibility_invalidation(
  target_campus_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if target_campus_id is null then return; end if;
  perform private.send_people_realtime_signal(
    'people:campus:' || target_campus_id::text,
    'people_teams_invalidated'
  );
end;
$$;

create or replace function private.notify_people_scope_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  new_row jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else '{}'::jsonb end;
  old_group_id uuid;
  new_group_id uuid;
  target_group_id uuid;
  target_group_type public.group_type;
  target_campus_id uuid;
  target_profile_id uuid;
  target_case_id uuid;
  campus_id_value uuid;
  changed boolean := true;
begin
  if tg_op = 'UPDATE' then
    case tg_table_name
      when 'profiles' then
        changed := row(old_row -> 'first_name', old_row -> 'last_name', old_row -> 'email', old_row -> 'status', old_row -> 'campus_id', old_row -> 'phone', old_row -> 'photo_path', old_row -> 'onboarding_completed_at', old_row -> 'gender')
          is distinct from row(new_row -> 'first_name', new_row -> 'last_name', new_row -> 'email', new_row -> 'status', new_row -> 'campus_id', new_row -> 'phone', new_row -> 'photo_path', new_row -> 'onboarding_completed_at', new_row -> 'gender');
      when 'profile_roles' then
        changed := row(old_row -> 'profile_id', old_row -> 'role') is distinct from row(new_row -> 'profile_id', new_row -> 'role');
      when 'invitations' then
        changed := row(old_row -> 'group_id', old_row -> 'auth_user_id', old_row -> 'status', old_row -> 'first_name', old_row -> 'last_name', old_row -> 'email')
          is distinct from row(new_row -> 'group_id', new_row -> 'auth_user_id', new_row -> 'status', new_row -> 'first_name', new_row -> 'last_name', new_row -> 'email');
      when 'groups' then
        changed := row(old_row -> 'group_type', old_row -> 'campus_id', old_row -> 'active', old_row -> 'name')
          is distinct from row(new_row -> 'group_type', new_row -> 'campus_id', new_row -> 'active', new_row -> 'name');
      when 'group_members' then
        changed := row(old_row -> 'group_id', old_row -> 'profile_id', old_row -> 'ended_at')
          is distinct from row(new_row -> 'group_id', new_row -> 'profile_id', new_row -> 'ended_at');
      when 'case_assignments' then
        changed := row(old_row -> 'assigned_group_id', old_row -> 'counseling_case_id', old_row -> 'assignment_type', old_row -> 'ended_at')
          is distinct from row(new_row -> 'assigned_group_id', new_row -> 'counseling_case_id', new_row -> 'assignment_type', new_row -> 'ended_at');
      when 'counseling_cases' then
        changed := row(old_row -> 'campus_id', old_row -> 'couple_group_id', old_row -> 'status')
          is distinct from row(new_row -> 'campus_id', new_row -> 'couple_group_id', new_row -> 'status');
      when 'supervision_assignments' then
        changed := row(old_row -> 'coach_group_id', old_row -> 'counselor_group_id', old_row -> 'ended_at')
          is distinct from row(new_row -> 'coach_group_id', new_row -> 'counselor_group_id', new_row -> 'ended_at');
      when 'campus_lead_assignments' then
        changed := row(old_row -> 'profile_id', old_row -> 'campus_id', old_row -> 'ended_at')
          is distinct from row(new_row -> 'profile_id', new_row -> 'campus_id', new_row -> 'ended_at');
      when 'campus_lead_coach_assignments' then
        changed := row(old_row -> 'campus_lead_group_id', old_row -> 'coach_group_id', old_row -> 'ended_at')
          is distinct from row(new_row -> 'campus_lead_group_id', new_row -> 'coach_group_id', new_row -> 'ended_at');
      when 'campus_lead_counselor_assignments' then
        changed := row(old_row -> 'campus_lead_group_id', old_row -> 'counselor_group_id', old_row -> 'ended_at')
          is distinct from row(new_row -> 'campus_lead_group_id', new_row -> 'counselor_group_id', new_row -> 'ended_at');
    end case;
    if not changed then return new; end if;
  end if;

  if tg_table_name = 'profiles' or tg_table_name = 'profile_roles' then
    target_profile_id := coalesce((new_row ->> 'id')::uuid, (old_row ->> 'id')::uuid, (new_row ->> 'profile_id')::uuid, (old_row ->> 'profile_id')::uuid);
    perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
    for target_group_id in
      select member.group_id from public.group_members member where member.profile_id = target_profile_id
      union
      select invitation.group_id from public.invitations invitation
      where invitation.group_id is not null
        and ((target_profile_id is not null and invitation.auth_user_id = target_profile_id)
          or ((old_row ->> 'email') is not null and invitation.email = lower(btrim(old_row ->> 'email')))
          or ((new_row ->> 'email') is not null and invitation.email = lower(btrim(new_row ->> 'email'))))
    loop
      select team.group_type, team.campus_id into target_group_type, target_campus_id
      from public.groups team where team.id = target_group_id;
      perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
      if target_campus_id is not null then
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'groups' then
    old_group_id := (old_row ->> 'id')::uuid;
    new_group_id := (new_row ->> 'id')::uuid;
    if old_group_id is not null then
      perform private.broadcast_people_team_invalidation(old_group_id, (old_row ->> 'group_type')::public.group_type, (old_row ->> 'campus_id')::uuid);
      perform private.broadcast_people_eligibility_invalidation((old_row ->> 'campus_id')::uuid);
    end if;
    if new_group_id is not null then
      perform private.broadcast_people_team_invalidation(new_group_id, (new_row ->> 'group_type')::public.group_type, (new_row ->> 'campus_id')::uuid);
      perform private.broadcast_people_eligibility_invalidation((new_row ->> 'campus_id')::uuid);
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'invitations' then
    old_group_id := (old_row ->> 'group_id')::uuid;
    new_group_id := (new_row ->> 'group_id')::uuid;
    perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
    foreach target_group_id in array array[old_group_id, new_group_id] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'group_members' then
    old_group_id := (old_row ->> 'group_id')::uuid;
    new_group_id := (new_row ->> 'group_id')::uuid;
    foreach target_group_id in array array[old_group_id, new_group_id] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'case_assignments' then
    old_group_id := (old_row ->> 'assigned_group_id')::uuid;
    new_group_id := (new_row ->> 'assigned_group_id')::uuid;
    target_case_id := coalesce((new_row ->> 'counseling_case_id')::uuid, (old_row ->> 'counseling_case_id')::uuid);
    perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
    foreach target_group_id in array array[old_group_id, new_group_id] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
      end if;
    end loop;
    select counseling_case.campus_id into campus_id_value from public.counseling_cases counseling_case where counseling_case.id = target_case_id;
    perform private.broadcast_people_eligibility_invalidation(campus_id_value);
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'counseling_cases' then
    old_group_id := (old_row ->> 'couple_group_id')::uuid;
    new_group_id := (new_row ->> 'couple_group_id')::uuid;
    perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
    foreach target_group_id in array array[old_group_id, new_group_id] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
      end if;
    end loop;
    for target_group_id in select assignment.assigned_group_id from public.case_assignments assignment where assignment.counseling_case_id = coalesce((new_row ->> 'id')::uuid, (old_row ->> 'id')::uuid)
    loop
      select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
      perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
    end loop;
    perform private.broadcast_people_eligibility_invalidation(coalesce((new_row ->> 'campus_id')::uuid, (old_row ->> 'campus_id')::uuid));
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'supervision_assignments' then
    foreach target_group_id in array array[(old_row ->> 'coach_group_id')::uuid, (old_row ->> 'counselor_group_id')::uuid, (new_row ->> 'coach_group_id')::uuid, (new_row ->> 'counselor_group_id')::uuid] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'campus_lead_coach_assignments' or tg_table_name = 'campus_lead_counselor_assignments' then
    foreach target_group_id in array array[(old_row ->> 'campus_lead_group_id')::uuid, (old_row ->> case when tg_table_name = 'campus_lead_coach_assignments' then 'coach_group_id' else 'counselor_group_id' end)::uuid, (new_row ->> 'campus_lead_group_id')::uuid, (new_row ->> case when tg_table_name = 'campus_lead_coach_assignments' then 'coach_group_id' else 'counselor_group_id' end)::uuid] loop
      if target_group_id is not null then
        select team.group_type, team.campus_id into target_group_type, target_campus_id from public.groups team where team.id = target_group_id;
        perform private.broadcast_people_team_invalidation(target_group_id, target_group_type, target_campus_id);
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'campus_lead_assignments' then
    perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
    foreach target_campus_id in array array[(old_row ->> 'campus_id')::uuid, (new_row ->> 'campus_id')::uuid] loop
      if target_campus_id is not null then
        perform private.broadcast_people_eligibility_invalidation(target_campus_id);
        for target_group_id in select team.id from public.groups team where team.campus_id = target_campus_id and team.group_type in ('campus_lead_team', 'coach_team', 'counselor_team') loop
          perform private.broadcast_people_team_invalidation(target_group_id, (select team.group_type from public.groups team where team.id = target_group_id), target_campus_id);
        end loop;
      end if;
    end loop;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  return null;
end;
$$;

revoke all on function private.send_people_realtime_signal(text, text) from public, anon, authenticated;
revoke all on function private.broadcast_people_team_invalidation(uuid, public.group_type, uuid) from public, anon, authenticated;
revoke all on function private.broadcast_people_eligibility_invalidation(uuid) from public, anon, authenticated;
revoke all on function private.notify_people_scope_change() from public, anon, authenticated;

create trigger notify_people_scope_change_profiles
before insert or update or delete on public.profiles
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_profile_roles
before insert or update or delete on public.profile_roles
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_invitations
before insert or update or delete on public.invitations
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_groups
before insert or update or delete on public.groups
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_group_members
before insert or update or delete on public.group_members
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_case_assignments
before insert or update or delete on public.case_assignments
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_counseling_cases
before insert or update or delete on public.counseling_cases
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_supervision_assignments
before insert or update or delete on public.supervision_assignments
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_campus_lead_assignments
before insert or update or delete on public.campus_lead_assignments
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_campus_lead_coach_assignments
before insert or update or delete on public.campus_lead_coach_assignments
for each row execute function private.notify_people_scope_change();
create trigger notify_people_scope_change_campus_lead_counselor_assignments
before insert or update or delete on public.campus_lead_counselor_assignments
for each row execute function private.notify_people_scope_change();

drop policy if exists people_teams_realtime_admin_read on realtime.messages;
create policy people_teams_realtime_admin_read
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and topic = 'people:admin'
  and private.current_user_has_role(array['super_admin', 'admin']::public.app_role[])
);

drop policy if exists people_teams_realtime_team_read on realtime.messages;
create policy people_teams_realtime_team_read
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and case
    when realtime.topic() ~ '^people:team:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.current_user_is_active()
      and private.current_user_can_access_group(split_part(realtime.topic(), ':', 3)::uuid)
    else false
  end
);

drop policy if exists people_teams_realtime_campus_read on realtime.messages;
create policy people_teams_realtime_campus_read
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and case
    when realtime.topic() ~ '^people:campus:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.current_user_is_active()
      and private.current_user_oversees_campus(split_part(realtime.topic(), ':', 3)::uuid)
    else false
  end
);

-- Restrictive guard also constrains any other permissive policy already
-- present on realtime.messages; channel authorization cannot be widened by OR.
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
    else false
  end
);

commit;
