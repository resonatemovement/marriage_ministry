-- Rollback-only DEV rehearsal. Replace the migration marker with the exact
-- prepared migration body and run as one transaction through linked DEV SQL.
begin;
-- WORKSPACE_TEAM_RELATIONSHIP_PROFILES_MIGRATION_SQL

create temporary table workspace_profile_assertions(assertion text primary key, result text not null);
grant select, insert on workspace_profile_assertions to authenticated, anon;

do $fixture$
declare
  adam uuid;
  steve uuid;
  john uuid;
  bond uuid;
  berry uuid;
  lead_team uuid;
  counselor_team uuid;
  john_team uuid;
  coach_team uuid;
  pending_counselor_team uuid;
  hayward uuid;
  fremont uuid;
begin
  select id into adam from public.profiles where first_name='Adam' and last_name='West' and status='active';
  select id into steve from public.profiles where first_name='Steve' and last_name='Rogers' and status='active';
  select id into john from public.profiles where first_name='John' and last_name='Wu' and status='active';
  select id into bond from public.profiles where first_name='James' and last_name='Bond' and status='active';
  select id into hayward from public.campuses where name='Hayward' and active;
  select id into fremont from public.campuses where name='Fremont' and active;
  select p.id into berry from public.profiles p
    join public.group_members m on m.profile_id=p.id and m.ended_at is null
    join public.groups g on g.id=m.group_id and g.group_type='campus_lead_team' and g.campus_id=hayward and g.active
    where p.first_name='Berry' and p.last_name='Alan' and p.status='active';
  select g.id into lead_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=berry and m.ended_at is null where g.group_type='campus_lead_team' and g.campus_id=hayward and g.active;
  select g.id into counselor_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=steve and m.ended_at is null where g.group_type='counselor_team' and g.campus_id=hayward and g.active;
  select g.id into john_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=john and m.ended_at is null where g.group_type='counselor_team' and g.campus_id=fremont and g.active;
  select id into pending_counselor_team from public.groups where group_type='counselor_team' and campus_id=hayward and name='Pending Counselor invitation' and active;
  select coach.id into coach_team from public.supervision_assignments s
    join public.groups counselor on counselor.id=s.counselor_group_id and counselor.id=john_team and counselor.group_type='counselor_team' and counselor.campus_id=fremont and counselor.active
    join public.groups coach on coach.id=s.coach_group_id and coach.group_type='coach_team' and coach.campus_id=fremont and coach.active
    where s.ended_at is null limit 1;
  if adam is null or steve is null or john is null or bond is null or berry is null or lead_team is null or counselor_team is null or john_team is null or coach_team is null or pending_counselor_team is null or hayward is null or fremont is null then
    raise exception 'Required actual DEV relationship identities or teams were not found';
  end if;
  if exists(select 1 from public.case_assignments where assigned_group_id=counselor_team and assignment_type='counselor' and ended_at is null) then raise exception 'Expected Steve and Peggy team to have no active Cases'; end if;
  if exists(select 1 from public.case_assignments where assigned_group_id=pending_counselor_team and assignment_type='counselor' and ended_at is null) then raise exception 'Expected pending Hayward Counselor team to have no active Cases'; end if;
  perform set_config('workspace_profile.adam',adam::text,true);
  perform set_config('workspace_profile.steve',steve::text,true);
  perform set_config('workspace_profile.john',john::text,true);
  perform set_config('workspace_profile.berry',berry::text,true);
  perform set_config('workspace_profile.bond',bond::text,true);
  perform set_config('workspace_profile.lead_team',lead_team::text,true);
  perform set_config('workspace_profile.counselor_team',counselor_team::text,true);
  perform set_config('workspace_profile.john_team',john_team::text,true);
  perform set_config('workspace_profile.coach_team',coach_team::text,true);
  perform set_config('workspace_profile.pending_counselor_team',pending_counselor_team::text,true);
  perform set_config('workspace_profile.profiles_hash',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by p.id),'')) from public.profiles p),true);
  perform set_config('workspace_profile.members_hash',(select md5(coalesce(string_agg(to_jsonb(m)::text,E'\n' order by m.group_id,m.member_position,m.profile_id),'')) from public.group_members m),true);
  perform set_config('workspace_profile.invitations_hash',(select md5(coalesce(string_agg(to_jsonb(i)::text,E'\n' order by i.id),'')) from public.invitations i),true);
  perform set_config('workspace_profile.assignments_hash',(select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) from public.case_assignments a),true);
  if has_function_privilege('anon','public.get_current_workspace_team_relationship_profile(text,uuid)','execute') then raise exception 'Anonymous role can execute relationship profile RPC'; end if;
  if not has_function_privilege('authenticated','public.get_current_workspace_team_relationship_profile(text,uuid)','execute') then raise exception 'Authenticated role cannot execute relationship profile RPC'; end if;
  insert into workspace_profile_assertions values ('actual_adam_steve_and_related_teams','PASS'),('authenticated_only_function_grant','PASS');
end;
$fixture$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',current_setting('workspace_profile.adam'),true);
do $coach$
declare team_row record;
begin
  select * into team_row from public.get_current_workspace_team_relationship_profile('coach',current_setting('workspace_profile.lead_team')::uuid);
  if team_row.team_id is null or team_row.relationship_type <> 'campus_lead' or team_row.campus_name <> 'Hayward' then raise exception 'Coach did not receive authorized same-campus Campus Lead profile'; end if;
  if not exists(select 1 from jsonb_array_elements(team_row.members) member where member->>'first_name'='Berry' and member->>'last_name'='Alan' and member ? 'email' and member ? 'phone' and member ? 'photo_path' and member ? 'status') then raise exception 'Authorized active Campus Lead profile fields are incomplete'; end if;
  if exists(select 1 from jsonb_array_elements(team_row.invitations) invite where invite->>'status'<>'pending' or not (invite ? 'email') or not (invite ? 'first_name') or invite ? 'token' or invite ? 'credential') then raise exception 'Pending invitation projection is invalid or includes credentials'; end if;
  insert into workspace_profile_assertions values ('coach_same_campus_lead_profile_and_contact','PASS'),('pending_invitation_projection_shape_and_no_credentials','PASS');
end;
$coach$;

select set_config('request.jwt.claim.sub',current_setting('workspace_profile.steve'),true);
do $counselor$
declare team_row record;
begin
  select * into team_row from public.get_current_workspace_team_relationship_profile('counselor',current_setting('workspace_profile.lead_team')::uuid);
  if team_row.team_id is null or team_row.relationship_type <> 'campus_lead' or team_row.campus_name <> 'Hayward' then raise exception 'Counselor without active Cases did not receive authorized same-campus Campus Lead profile'; end if;
  insert into workspace_profile_assertions values ('counselor_same_campus_lead_profile_without_active_cases','PASS');
end;
$counselor$;

select set_config('request.jwt.claim.sub',current_setting('workspace_profile.john'),true);
do $assigned_coach$
declare team_row record;
begin
  select * into team_row from public.get_current_workspace_team_relationship_profile('counselor',current_setting('workspace_profile.coach_team')::uuid);
  if team_row.team_id is null or team_row.relationship_type <> 'coach' or team_row.group_type <> 'coach_team' or team_row.campus_name <> 'Fremont' then raise exception 'Counselor did not receive authorized assigned Coach profile'; end if;
  if jsonb_array_length(team_row.members) = 0 and jsonb_array_length(team_row.invitations) = 0 then raise exception 'Assigned Coach profile has no member/invitation cards'; end if;
  insert into workspace_profile_assertions values ('counselor_assigned_coach_profile','PASS');
end;
$assigned_coach$;

do $denials$
begin
  perform set_config('request.jwt.claim.sub',current_setting('workspace_profile.adam'),true);
  if exists(select 1 from public.get_current_workspace_team_relationship_profile('coach',current_setting('workspace_profile.coach_team')::uuid)) then raise exception 'Hayward Coach actor read a Fremont Coach profile'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('workspace_profile.steve'),true);
  if exists(select 1 from public.get_current_workspace_team_relationship_profile('coach',current_setting('workspace_profile.lead_team')::uuid)) then raise exception 'Counselor actor was allowed to use Coach workspace relationship scope'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('workspace_profile.bond'),true);
  if exists(select 1 from public.get_current_workspace_team_relationship_profile('counselor',current_setting('workspace_profile.coach_team')::uuid)) then raise exception 'Couple actor read a staff relationship profile'; end if;
  insert into workspace_profile_assertions values ('cross_campus_and_wrong_workspace_denied','PASS'),('unrelated_couple_denied','PASS');
end;
$denials$;

select set_config('request.jwt.claim.sub',current_setting('workspace_profile.berry'),true);
do $campus_lead_directory$
declare team_row record;
begin
  select * into team_row from public.get_campus_lead_team_directory((select id from public.campuses where name='Hayward' and active)) where team_id=current_setting('workspace_profile.pending_counselor_team')::uuid;
  if team_row.team_id is null then raise exception 'Campus Lead directory did not expose the same-campus Counselor Team'; end if;
  if not exists(select 1 from jsonb_array_elements(team_row.pending_invitations) invite where invite->>'status'='pending' and invite ? 'first_name' and invite ? 'email' and not (invite ? 'token') and not (invite ? 'credential')) then raise exception 'Authorized pending invitation name, email, or status is missing'; end if;
  insert into workspace_profile_assertions values ('campus_lead_pending_member_detail_independent_of_case_scope','PASS');
end;
$campus_lead_directory$;

set local role anon;
do $anonymous$
begin
  begin
    perform * from public.get_current_workspace_team_relationship_profile('coach',current_setting('workspace_profile.lead_team')::uuid);
    raise exception 'Anonymous invocation unexpectedly succeeded';
  exception when insufficient_privilege then
    insert into workspace_profile_assertions values ('anonymous_rpc_execution_denied','PASS');
  end;
end;
$anonymous$;

reset role;
do $preservation$
begin
  if current_setting('workspace_profile.profiles_hash') <> (select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by p.id),'')) from public.profiles p) then raise exception 'Profiles changed'; end if;
  if current_setting('workspace_profile.members_hash') <> (select md5(coalesce(string_agg(to_jsonb(m)::text,E'\n' order by m.group_id,m.member_position,m.profile_id),'')) from public.group_members m) then raise exception 'Memberships or member ordering changed'; end if;
  if current_setting('workspace_profile.invitations_hash') <> (select md5(coalesce(string_agg(to_jsonb(i)::text,E'\n' order by i.id),'')) from public.invitations i) then raise exception 'Invitations changed'; end if;
  if current_setting('workspace_profile.assignments_hash') <> (select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) from public.case_assignments a) then raise exception 'Assignments or history changed'; end if;
  insert into workspace_profile_assertions values ('existing_profiles_memberships_order_invitations_and_assignments_unchanged','PASS');
end;
$preservation$;

select assertion,result from workspace_profile_assertions order by assertion;
rollback;
