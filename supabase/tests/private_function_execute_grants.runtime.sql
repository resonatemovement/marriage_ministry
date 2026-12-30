-- Rollback-only runtime contract for 20261230100000_harden_private_function_execute_grants.sql.
-- Uses existing read-only DEV rows as authorization contexts; it creates no persistent records.
begin;

do $contract$
declare signature text;
begin
  foreach signature in array array[
    'private.case_session_homework_complete(uuid,uuid)',
    'private.current_user_can_manage_homework_assignment_revision(uuid)',
    'private.current_user_can_read_homework_assignment_revision(uuid)',
    'private.reject_acceptance_during_invitation_edit()',
    'private.reject_retired_campus_lead_counselor_assignment()',
    'private.set_staff_invitation_position()',
    'private.validate_campus_lead_counselor_assignment()'
  ] loop
    if has_function_privilege('public',signature,'execute') or has_function_privilege('anon',signature,'execute') then
      raise exception 'PUBLIC/anon execution remains on %', signature;
    end if;
  end loop;
  if has_function_privilege('authenticated','private.case_session_homework_complete(uuid,uuid)','execute') then
    raise exception 'Authenticated caller can invoke internal Homework completion helper directly';
  end if;
  if not has_function_privilege('authenticated','private.current_user_can_manage_homework_assignment_revision(uuid)','execute')
    or not has_function_privilege('authenticated','private.current_user_can_read_homework_assignment_revision(uuid)','execute') then
    raise exception 'Authenticated RLS helper grants are missing';
  end if;
  if has_function_privilege('authenticated','private.reject_acceptance_during_invitation_edit()','execute')
    or has_function_privilege('authenticated','private.reject_retired_campus_lead_counselor_assignment()','execute')
    or has_function_privilege('authenticated','private.set_staff_invitation_position()','execute')
    or has_function_privilege('authenticated','private.validate_campus_lead_counselor_assignment()','execute') then
    raise exception 'Trigger-only function is executable by authenticated';
  end if;
  if (select count(*) from pg_trigger trigger_row join pg_proc fn on fn.oid=trigger_row.tgfoid join pg_namespace ns on ns.oid=fn.pronamespace where not trigger_row.tgisinternal and ns.nspname='private' and fn.proname in ('reject_acceptance_during_invitation_edit','reject_retired_campus_lead_counselor_assignment','set_staff_invitation_position','validate_campus_lead_counselor_assignment')) <> 3 then
    raise exception 'Expected trigger dependencies changed';
  end if;
  if (select count(*) from pg_trigger trigger_row join pg_proc fn on fn.oid=trigger_row.tgfoid join pg_namespace ns on ns.oid=fn.pronamespace where not trigger_row.tgisinternal and trigger_row.tgrelid='public.campus_lead_counselor_assignments'::regclass and ns.nspname='private' and fn.proname='prevent_retired_campus_lead_staff_assignment_write') <> 1 then
    raise exception 'Installed retired-assignment guard trigger is missing';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in ('case_session_homework_complete','current_user_can_manage_homework_assignment_revision','current_user_can_read_homework_assignment_revision','reject_acceptance_during_invitation_edit','reject_retired_campus_lead_counselor_assignment','set_staff_invitation_position','validate_campus_lead_counselor_assignment') and (not p.prosecdef or not ('search_path=""'=any(p.proconfig)) and p.proname <> 'reject_acceptance_during_invitation_edit' and p.proname <> 'set_staff_invitation_position')) then
    raise exception 'Function security-definer/search_path contract changed';
  end if;
end;
$contract$;

-- Build a private temporary fixture from existing active assigned-team, Case
-- Session/Homework revision, and Couple participant rows. No source rows change.
create temporary table private_function_grant_fixture on commit drop as
with eligible as (
  select admin_profile.id as admin_profile_id,
    team_member.profile_id as assigned_staff_profile_id,
    participant.id as participant_profile_id,
    revision.id as revision_id,
    assigned_team.id as team_id
  from public.profiles admin_profile
  join public.profile_roles admin_role
    on admin_role.profile_id = admin_profile.id
   and admin_role.role in ('admin', 'super_admin')
  join public.counseling_cases counseling_case
    on counseling_case.status = 'active' and counseling_case.closed_at is null
  join public.case_assignments counselor_assignment
    on counselor_assignment.counseling_case_id = counseling_case.id
   and counselor_assignment.assignment_type = 'counselor'
   and counselor_assignment.ended_at is null
  join public.groups assigned_team
    on assigned_team.id = counselor_assignment.assigned_group_id
   and assigned_team.active
   and assigned_team.group_type in ('campus_lead_team', 'coach_team', 'counselor_team')
  join public.group_members team_member
    on team_member.group_id = assigned_team.id and team_member.ended_at is null
  join public.profiles staff_profile
    on staff_profile.id = team_member.profile_id and staff_profile.status = 'active'
  join public.profile_roles staff_role
    on staff_role.profile_id = team_member.profile_id
   and staff_role.role = case assigned_team.group_type
     when 'campus_lead_team' then 'campus_lead'::public.app_role
     when 'coach_team' then 'coach'::public.app_role
     else 'counselor'::public.app_role
   end
  join public.group_members couple_member
    on couple_member.group_id = counseling_case.couple_group_id and couple_member.ended_at is null
  join public.profiles participant
    on participant.id = couple_member.profile_id and participant.status = 'active'
  join public.profile_roles participant_role
    on participant_role.profile_id = participant.id and participant_role.role = 'couple'
  join public.case_sessions case_session
    on case_session.counseling_case_id = counseling_case.id and case_session.status = 'active'
   and case_session.homework_assignment_revision_id is not null
  join public.homework_assignment_revisions revision
    on revision.id = case_session.homework_assignment_revision_id and revision.ended_at is null
  join public.homework_assignments homework_assignment
    on homework_assignment.id = revision.homework_assignment_id
   and homework_assignment.counseling_case_id = counseling_case.id
   and homework_assignment.unassigned_at is null
  where admin_profile.status = 'active'
    and admin_profile.id <> team_member.profile_id
  order by counseling_case.id, case_session.actual_sequence desc, participant.id
  limit 1
)
select * from eligible;

do $fixture_guard$
begin
  if (select count(*) from private_function_grant_fixture) <> 1 then
    raise exception 'An active Admin/Super Admin, assigned team member, Couple participant, and active Homework revision fixture is required';
  end if;
end;
$fixture_guard$;

create temporary table private_function_invitation_fixture on commit drop as
select team.id as team_id, team.campus_id, admin_profile.id as admin_profile_id
from public.groups team
join public.profiles admin_profile on admin_profile.status='active'
join public.profile_roles admin_role on admin_role.profile_id=admin_profile.id and admin_role.role in ('admin','super_admin')
where team.active and team.group_type='counselor_team' and team.campus_id is not null
  and exists (
    select 1 from (values (1::smallint),(2::smallint)) seat(position)
    where not exists (select 1 from public.invitations invitation where invitation.group_id=team.id and invitation.status='pending' and invitation.member_position=seat.position)
      and not exists (select 1 from public.group_members member where member.group_id=team.id and member.ended_at is null and member.member_position=seat.position)
  )
order by team.id limit 1;

do $invitation_trigger_runtime$
declare
  invite_fixture record;
  synthetic_invitation_id uuid;
  assigned_position smallint;
  blocked boolean := false;
begin
  select * into strict invite_fixture from private_function_invitation_fixture;
  insert into public.invitations (email, first_name, last_name, intended_role, campus_id, group_id, invited_by)
  values ('private-function-contract-' || gen_random_uuid()::text || '@example.invalid', 'Runtime', 'Contract', 'counselor', invite_fixture.campus_id, invite_fixture.team_id, invite_fixture.admin_profile_id)
  returning id, member_position into synthetic_invitation_id, assigned_position;
  if assigned_position not in (1,2) then
    raise exception 'Staff invitation position trigger did not assign an open member position';
  end if;
  insert into private.pending_invitation_edit_claims (invitation_id, actor_id, old_first_name, old_last_name, old_email, new_first_name, new_last_name, new_email)
  values (synthetic_invitation_id, invite_fixture.admin_profile_id, 'Runtime', 'Contract', 'private-function-contract-old@example.invalid', 'Runtime', 'Contract', 'private-function-contract-new@example.invalid');
  begin
    update public.invitations set status='accepted', accepted_at=clock_timestamp() where id=synthetic_invitation_id;
  exception when others then
    if sqlerrm <> 'Invitation details are being updated' then raise; end if;
    blocked := true;
  end;
  if not blocked then
    raise exception 'Invitation acceptance protection did not reject the synthetic claimed invitation';
  end if;
end;
$invitation_trigger_runtime$;

do $retired_assignment_trigger_runtime$
declare
  actor_id uuid;
  blocked boolean := false;
begin
  select admin_profile_id into strict actor_id from private_function_grant_fixture;
  begin
    insert into public.campus_lead_counselor_assignments (campus_lead_group_id, counselor_group_id, assigned_by)
    values (gen_random_uuid(), gen_random_uuid(), actor_id);
  exception when others then
    if sqlerrm <> 'Manual Campus Lead staff assignments are retired' then raise; end if;
    blocked := true;
  end;
  if not blocked then
    raise exception 'Retired Campus Lead assignment protection did not block a synthetic assignment';
  end if;
end;
$retired_assignment_trigger_runtime$;

-- The newer retirement guard intentionally runs first and makes the legacy
-- assignment validator unreachable during normal application writes. Temporarily
-- disable only that guard inside this rollback-only test to exercise validation
-- itself with an invalid synthetic relation, then restore it before rollback.
do $campus_assignment_validation_runtime$
declare
  actor_id uuid;
  blocked boolean := false;
begin
  select admin_profile_id into strict actor_id from private_function_grant_fixture;
  execute 'alter table public.campus_lead_counselor_assignments disable trigger prevent_retired_campus_lead_staff_assignment_write';
  begin
    insert into public.campus_lead_counselor_assignments (campus_lead_group_id, counselor_group_id, assigned_by)
    values (gen_random_uuid(), gen_random_uuid(), actor_id);
  exception when others then
    if sqlerrm <> 'Campus Lead and Counselor teams must be active and on the same campus' then raise; end if;
    blocked := true;
  end;
  execute 'alter table public.campus_lead_counselor_assignments enable trigger prevent_retired_campus_lead_staff_assignment_write';
  if not blocked then
    raise exception 'Campus Lead assignment validation did not reject an invalid synthetic relation';
  end if;
end;
$campus_assignment_validation_runtime$;

grant select on private_function_grant_fixture to authenticated;
set local role authenticated;

do $authenticated_runtime$
declare
  fixture record;
  visible_revision boolean;
  oversight_rows integer;
begin
  if current_user <> 'authenticated' then
    raise exception 'Runtime assertions are not executing with the authenticated database role';
  end if;
  select * into strict fixture from private_function_grant_fixture;

  -- Admin can call the two existing RLS helpers and the existing SECURITY
  -- DEFINER oversight RPC, which evaluates the internal completion helper.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.admin_profile_id::text, 'session_id', 'abababab-abab-4aba-8aba-abababababab')::text, true);
  perform set_config('request.jwt.claim.sub', fixture.admin_profile_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', 'abababab-abab-4aba-8aba-abababababab', true);
  if private.current_user_can_read_homework_assignment_revision(fixture.revision_id) is not true then
    raise exception 'Authenticated Admin lost Homework revision read helper access';
  end if;
  select count(*) into oversight_rows from public.get_counseling_oversight_progress(fixture.team_id);
  if oversight_rows < 1 then
    raise exception 'Authorized oversight RPC did not exercise the internal Homework completion helper';
  end if;

  -- An active member of the assigned Counselor-of-record team retains manage
  -- helper execution and the existing RLS visibility of its revision.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.assigned_staff_profile_id::text, 'session_id', 'cdcdcdcd-cdcd-4cdc-8dcd-cdcdcdcdcdcd')::text, true);
  perform set_config('request.jwt.claim.sub', fixture.assigned_staff_profile_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', 'cdcdcdcd-cdcd-4cdc-8dcd-cdcdcdcdcdcd', true);
  if private.current_user_can_manage_homework_assignment_revision(fixture.revision_id) is not true then
    raise exception 'Assigned active team member lost Homework revision management helper access';
  end if;
  select exists (select 1 from public.homework_assignment_revisions where id = fixture.revision_id) into visible_revision;
  if not visible_revision then
    raise exception 'Existing Homework revision RLS policy no longer exposes the assigned revision';
  end if;

  -- A Couple participant retains own-revision read access and no manage access.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', fixture.participant_profile_id::text, 'session_id', 'dededede-dede-4ded-8ded-dededededede')::text, true);
  perform set_config('request.jwt.claim.sub', fixture.participant_profile_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.session_id', 'dededede-dede-4ded-8ded-dededededede', true);
  if private.current_user_can_read_homework_assignment_revision(fixture.revision_id) is not true
    or private.current_user_can_manage_homework_assignment_revision(fixture.revision_id) is true then
    raise exception 'Couple participant Homework revision read/manage authorization changed';
  end if;
  select exists (select 1 from public.homework_assignment_revisions where id = fixture.revision_id) into visible_revision;
  if not visible_revision then
    raise exception 'Existing Homework revision RLS policy no longer exposes the participant revision';
  end if;

  -- Internal and trigger-only functions remain unavailable as direct calls.
  begin
    perform private.case_session_homework_complete('00000000-0000-4000-8000-000000000000'::uuid, '00000000-0000-4000-8000-000000000000'::uuid);
    raise exception 'Authenticated caller directly invoked the internal completion helper';
  exception when insufficient_privilege then
    null;
  end;
  if has_function_privilege('authenticated', 'private.reject_acceptance_during_invitation_edit()', 'execute')
    or has_function_privilege('authenticated', 'private.reject_retired_campus_lead_counselor_assignment()', 'execute')
    or has_function_privilege('authenticated', 'private.set_staff_invitation_position()', 'execute')
    or has_function_privilege('authenticated', 'private.validate_campus_lead_counselor_assignment()', 'execute')
    or has_function_privilege('authenticated', 'private.prevent_retired_campus_lead_staff_assignment_write()', 'execute') then
    raise exception 'Authenticated role has direct EXECUTE on a trigger-only function';
  end if;
end;
$authenticated_runtime$;

reset role;
set local role anon;
do $anonymous_runtime$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private'
      and p.proname in ('case_session_homework_complete','current_user_can_manage_homework_assignment_revision','current_user_can_read_homework_assignment_revision','prevent_retired_campus_lead_staff_assignment_write')
      and has_function_privilege('anon', p.oid, 'execute')
  ) then
    raise exception 'Anonymous role retains direct EXECUTE on a protected private helper';
  end if;
  begin
    perform private.current_user_can_read_homework_assignment_revision('00000000-0000-4000-8000-000000000000'::uuid);
    raise exception 'Anonymous caller invoked a private Homework RLS helper';
  exception when insufficient_privilege then
    null;
  end;
end;
$anonymous_runtime$;

rollback;
