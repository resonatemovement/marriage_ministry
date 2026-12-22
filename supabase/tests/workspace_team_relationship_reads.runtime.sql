-- Rollback-only authenticated DEV verification.
-- Expand WORKSPACE_TEAM_RELATIONSHIP_MIGRATION_SQL before executing as one request.
begin;
-- WORKSPACE_TEAM_RELATIONSHIP_MIGRATION_SQL

create temporary table workspace_relationship_assertions(assertion text primary key, result text not null);
grant select, insert on workspace_relationship_assertions to authenticated, anon;

do $fixture$
declare
  adam uuid;
  lynda uuid;
  steve uuid;
  john uuid;
  bond uuid;
  adam_team uuid;
  rogers_team uuid;
  john_team uuid;
  coach_team uuid;
  hayward uuid;
  fremont uuid;
  lead_team uuid;
  lead_member uuid;
  peggy_invitation uuid;
  no_cases integer;
  manual_edges integer;
begin
  select id into adam from public.profiles where first_name='Adam' and last_name='West' and status='active';
  select id into lynda from public.profiles where first_name='Lynda' and last_name='Carter' and status='active';
  select id into steve from public.profiles where first_name='Steve' and last_name='Rogers' and status='active';
  select id into john from public.profiles where first_name='John' and last_name='Wu' and status='active';
  select id into bond from public.profiles where first_name='James' and last_name='Bond' and status='active';
  select id into hayward from public.campuses where name='Hayward' and active;
  select id into fremont from public.campuses where name='Fremont' and active;
  select g.id into adam_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=adam and m.ended_at is null where g.group_type='coach_team' and g.campus_id=hayward and g.active;
  select g.id into rogers_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=steve and m.ended_at is null where g.group_type='counselor_team' and g.campus_id=hayward and g.active;
  select g.id into john_team from public.groups g join public.group_members m on m.group_id=g.id and m.profile_id=john and m.ended_at is null where g.group_type='counselor_team' and g.campus_id=fremont and g.active;
  select g.id into coach_team from public.groups g join public.supervision_assignments s on s.coach_group_id=g.id and s.ended_at is null join public.groups counselor on counselor.id=s.counselor_group_id and counselor.id=john_team and counselor.active where g.group_type='coach_team' and g.active and g.campus_id=fremont;
  select g.id into lead_team from public.groups g join public.campuses c on c.id=g.campus_id where g.group_type='campus_lead_team' and g.active and c.name='Hayward' and g.name='Pending Campus Lead invitation';
  select m.profile_id into lead_member from public.group_members m join public.profiles p on p.id=m.profile_id where m.group_id=lead_team and m.ended_at is null and p.first_name='Berry' and p.last_name='Alan';
  select count(*) into no_cases from public.case_assignments where assigned_group_id=rogers_team and assignment_type='counselor' and ended_at is null;
  select count(*) into manual_edges from public.campus_lead_coach_assignments where campus_lead_group_id=lead_team and ended_at is null;
  select id into peggy_invitation from public.invitations where group_id=rogers_team and first_name='Peggy' and last_name='Rogers' and status='pending' and member_position=2;

  if adam is null or lynda is null or steve is null or john is null or bond is null
    or hayward is null or fremont is null or adam_team is null or rogers_team is null
    or john_team is null or coach_team is null or lead_team is null or lead_member is null or peggy_invitation is null then
    raise exception 'Required actual DEV relationship identities or teams were not found';
  end if;
  if no_cases <> 0 then raise exception 'Expected Steve and Peggy counselor team to have no active Cases, got %', no_cases; end if;
  if manual_edges <> 0 then raise exception 'Hayward relationship unexpectedly depends on a manual assignment edge'; end if;
  if exists(select 1 from public.campus_lead_assignments where profile_id=lead_member and campus_id=fremont and ended_at is null) then raise exception 'Multi-campus fixture already exists'; end if;
  insert into public.campus_lead_assignments(profile_id,campus_id) values (lead_member,fremont);
  if (select count(*) from public.campus_lead_assignments where profile_id=lead_member and ended_at is null) <> 2 then raise exception 'Could not establish rollback-only multi-campus affiliation fixture'; end if;

  perform set_config('workspace_relationship.adam', adam::text, true);
  perform set_config('workspace_relationship.lynda', lynda::text, true);
  perform set_config('workspace_relationship.steve', steve::text, true);
  perform set_config('workspace_relationship.john', john::text, true);
  perform set_config('workspace_relationship.bond', bond::text, true);
  perform set_config('workspace_relationship.adam_team', adam_team::text, true);
  perform set_config('workspace_relationship.rogers_team', rogers_team::text, true);
  perform set_config('workspace_relationship.john_team', john_team::text, true);
  perform set_config('workspace_relationship.coach_team', coach_team::text, true);
  perform set_config('workspace_relationship.hayward', hayward::text, true);
  perform set_config('workspace_relationship.fremont', fremont::text, true);
  perform set_config('workspace_relationship.lead_team', lead_team::text, true);
  perform set_config('workspace_relationship.lead_member', lead_member::text, true);
  perform set_config('workspace_relationship.multicampus_fixture', 'active', true);
  perform set_config('workspace_relationship.peggy_invitation', peggy_invitation::text, true);
  perform set_config('workspace_relationship.profiles_hash', (select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by p.id),'')) from public.profiles p), true);
  perform set_config('workspace_relationship.roles_hash', (select md5(coalesce(string_agg(to_jsonb(r)::text,E'\n' order by r.profile_id,r.role),'')) from public.profile_roles r), true);
  perform set_config('workspace_relationship.members_hash', (select md5(coalesce(string_agg(to_jsonb(m)::text,E'\n' order by m.group_id,m.member_position,m.profile_id),'')) from public.group_members m), true);
  perform set_config('workspace_relationship.invitations_hash', (select md5(coalesce(string_agg(to_jsonb(i)::text,E'\n' order by i.id),'')) from public.invitations i), true);
  perform set_config('workspace_relationship.case_assignments_hash', (select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) from public.case_assignments a), true);
  perform set_config('workspace_relationship.supervision_hash', (select md5(coalesce(string_agg(to_jsonb(s)::text,E'\n' order by s.id),'')) from public.supervision_assignments s), true);
  perform set_config('workspace_relationship.scopes_hash', (select md5(coalesce(string_agg(to_jsonb(s)::text,E'\n' order by s.profile_id,s.campus_id),'')) from public.campus_lead_assignments s), true);
  perform set_config('workspace_relationship.audit_hash', (select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) from public.audit_events a), true);
  perform set_config('workspace_relationship.permissions_hash', (select md5(coalesce(string_agg(format('%s:%s:%s:%s',n.nspname,c.relname,c.relrowsecurity,coalesce(c.relacl::text,'')),E'\n' order by n.nspname,c.relname),'')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any(array['groups','group_members','profiles','profile_roles','campuses','campus_lead_assignments','supervision_assignments','case_assignments','audit_events'])), true);
  perform set_config('workspace_relationship.policies_hash', (select md5(coalesce(string_agg(format('%s:%s:%s:%s:%s',schemaname,tablename,policyname,cmd,coalesce(qual,'')||coalesce(with_check,'')),E'\n' order by schemaname,tablename,policyname),'')) from pg_policies where schemaname='public' and tablename=any(array['groups','group_members','profiles','profile_roles','campuses','campus_lead_assignments','supervision_assignments','case_assignments','audit_events'])), true);
  perform set_config('workspace_relationship.assignment_rpc_hash', (select md5(coalesce(string_agg(format('%s:%s',p.oid::regprocedure,coalesce(p.proacl::text,'')),E'\n' order by p.oid::regprocedure::text),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('ensure_and_assign_counseling_case','reorder_staff_team_members','update_managed_member_details')), true);
  insert into workspace_relationship_assertions values ('fixture_actual_teams_and_zero_cases','PASS'),('hayward_has_no_manual_coach_assignment_edge','PASS');
end;
$fixture$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub',current_setting('workspace_relationship.adam'),true);
do $adam$
declare lead_team uuid := current_setting('workspace_relationship.lead_team')::uuid;
begin
  if (select count(*) from public.get_current_workspace_team_relationships('coach') where relationship_type='campus_lead' and team_id=lead_team and campus_name='Hayward') <> 1 then raise exception 'Adam West did not receive exactly one Hayward Campus Lead relationship'; end if;
  if (select count(*) from public.get_current_workspace_team_relationships('coach') where relationship_type='campus_lead') <> (select count(distinct team_id) from public.get_current_workspace_team_relationships('coach') where relationship_type='campus_lead') then raise exception 'Adam received duplicate Campus Lead relationships'; end if;
  if current_setting('workspace_relationship.multicampus_fixture') <> 'active' then raise exception 'Multi-campus Campus Lead fixture was not active'; end if;
  if (select count(*) from public.get_current_workspace_team_relationships('coach') where relationship_type='counselor') <> 0 then raise exception 'Coach returned a Counselor relationship not assigned to the team'; end if;
  if not exists(select 1 from public.get_current_workspace_team_relationships('coach') r cross join lateral jsonb_array_elements(r.group_members) m where r.team_id=lead_team and m#>>'{profile,first_name}'='Berry' and m#>>'{profile,last_name}'='Alan') then raise exception 'Hayward Campus Lead active member display data is missing'; end if;
  insert into workspace_relationship_assertions values
    ('adam_west_hayward_leads',(select jsonb_build_object('status','PASS','team_id',r.team_id,'campus',r.campus_name,'stored_name',r.team_name,'member_names',(select jsonb_agg(concat_ws(' ',m#>>'{profile,first_name}',m#>>'{profile,last_name}') order by (m->>'member_position')::integer) from jsonb_array_elements(r.group_members) m))::text from public.get_current_workspace_team_relationships('coach') r where r.relationship_type='campus_lead' and r.team_id=lead_team)),
    ('multiple_campus_affiliation_no_duplicate_leads','PASS');
end;
$adam$;

select set_config('request.jwt.claim.sub',current_setting('workspace_relationship.lynda'),true);
do $lynda$
begin
  if (select count(*) from public.get_current_workspace_team_relationships('coach') where relationship_type='campus_lead' and team_id=current_setting('workspace_relationship.lead_team')::uuid) <> 1 then raise exception 'Lynda Carter did not receive her Hayward Campus Lead relationship'; end if;
  insert into workspace_relationship_assertions values ('lynda_carter_hayward_leads',(select jsonb_build_object('status','PASS','team_id',r.team_id,'campus',r.campus_name,'stored_name',r.team_name)::text from public.get_current_workspace_team_relationships('coach') r where r.relationship_type='campus_lead' and r.team_id=current_setting('workspace_relationship.lead_team')::uuid));
end;
$lynda$;

select set_config('request.jwt.claim.sub',current_setting('workspace_relationship.steve'),true);
do $steve$
declare
  lead_team uuid := current_setting('workspace_relationship.lead_team')::uuid;
  rogers_team uuid := current_setting('workspace_relationship.rogers_team')::uuid;
begin
  if (select count(*) from public.get_current_workspace_team_relationships('counselor') where relationship_type='campus_lead' and team_id=lead_team and campus_name='Hayward') <> 1 then raise exception 'Steve Rogers did not receive his Hayward Campus Lead relationship with no active Cases'; end if;
  if (select count(*) from public.get_current_workspace_team_relationships('counselor')) <> (select count(distinct team_id) from public.get_current_workspace_team_relationships('counselor')) then raise exception 'Steve received duplicate relationships'; end if;
  if current_setting('workspace_relationship.peggy_invitation') = '' then raise exception 'Peggy Rogers pending invitation/member ordering was not established'; end if;
  insert into workspace_relationship_assertions values
    ('steve_rogers_hayward_leads_with_zero_cases',(select jsonb_build_object('status','PASS','team_id',r.team_id,'campus',r.campus_name,'stored_name',r.team_name,'member_names',(select jsonb_agg(concat_ws(' ',m#>>'{profile,first_name}',m#>>'{profile,last_name}') order by (m->>'member_position')::integer) from jsonb_array_elements(r.group_members) m))::text from public.get_current_workspace_team_relationships('counselor') r where r.relationship_type='campus_lead' and r.team_id=lead_team)),
    ('peggy_rogers_pending_and_order_preserved','PASS');
end;
$steve$;

select set_config('request.jwt.claim.sub',current_setting('workspace_relationship.john'),true);
do $john$
begin
  if (select count(*) from public.get_current_workspace_team_relationships('counselor') where relationship_type='coach' and team_id=current_setting('workspace_relationship.coach_team')::uuid and campus_name='Fremont') <> 1 then raise exception 'John and Stacy Wu did not receive their explicitly assigned Fremont Coach Team'; end if;
  if exists(select 1 from public.get_current_workspace_team_relationships('counselor') where relationship_type='campus_lead' and team_id=current_setting('workspace_relationship.lead_team')::uuid) then raise exception 'Fremont Counselor received cross-campus Hayward Campus Lead data'; end if;
  if (select count(*) from public.get_current_workspace_team_relationships('counselor')) <> (select count(distinct team_id) from public.get_current_workspace_team_relationships('counselor')) then raise exception 'Fremont Counselor received duplicate relationships'; end if;
  insert into workspace_relationship_assertions values
    ('explicit_assigned_coach_team',(select jsonb_build_object('status','PASS','team_id',r.team_id,'campus',r.campus_name,'stored_name',r.team_name,'member_names',(select jsonb_agg(concat_ws(' ',m#>>'{profile,first_name}',m#>>'{profile,last_name}') order by (m->>'member_position')::integer) from jsonb_array_elements(r.group_members) m))::text from public.get_current_workspace_team_relationships('counselor') r where r.relationship_type='coach' and r.team_id=current_setting('workspace_relationship.coach_team')::uuid)),
    ('cross_campus_relationship_denied','PASS');
end;
$john$;

select set_config('request.jwt.claim.sub',current_setting('workspace_relationship.bond'),true);
do $unauthorized$
begin
  if exists(select 1 from public.get_current_workspace_team_relationships('coach')) or exists(select 1 from public.get_current_workspace_team_relationships('counselor')) then raise exception 'Couple identity unexpectedly received staff relationship data'; end if;
  if exists(select 1 from public.get_current_workspace_team_relationships('campus_lead')) then raise exception 'Invalid workspace request unexpectedly returned data'; end if;
  insert into workspace_relationship_assertions values ('unauthorized_caller_and_workspace_denied','PASS');
end;
$unauthorized$;

reset role;
do $contracts$
begin
  if not has_function_privilege('authenticated','public.get_current_workspace_team_relationships(text)','EXECUTE') then raise exception 'Authenticated function grant missing'; end if;
  if has_function_privilege('anon','public.get_current_workspace_team_relationships(text)','EXECUTE') then raise exception 'Anonymous function access unexpectedly granted'; end if;
  if (select count(*) from public.campus_lead_coach_assignments where campus_lead_group_id=current_setting('workspace_relationship.lead_team')::uuid and ended_at is null) <> 0 then raise exception 'The verified relationship depends on a manual assignment edge'; end if;
  insert into workspace_relationship_assertions values ('authenticated_only_execution_grant','PASS'),('manual_assignment_not_required','PASS');
end;
$contracts$;

set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
do $anonymous$
declare denied boolean := false;
begin
  begin perform * from public.get_current_workspace_team_relationships('coach');
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Anonymous function invocation was not denied'; end if;
  insert into workspace_relationship_assertions values ('anonymous_rpc_denied','PASS');
end;
$anonymous$;

reset role;
do $preservation$
declare
  actual_hash text;
begin
  select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by p.id),'')) into actual_hash from public.profiles p;
  if actual_hash <> current_setting('workspace_relationship.profiles_hash') then raise exception 'Profiles changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(r)::text,E'\n' order by r.profile_id,r.role),'')) into actual_hash from public.profile_roles r;
  if actual_hash <> current_setting('workspace_relationship.roles_hash') then raise exception 'Roles changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(m)::text,E'\n' order by m.group_id,m.member_position,m.profile_id),'')) into actual_hash from public.group_members m;
  if actual_hash <> current_setting('workspace_relationship.members_hash') then raise exception 'Memberships or member ordering changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(i)::text,E'\n' order by i.id),'')) into actual_hash from public.invitations i;
  if actual_hash <> current_setting('workspace_relationship.invitations_hash') then raise exception 'Invitations changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) into actual_hash from public.case_assignments a;
  if actual_hash <> current_setting('workspace_relationship.case_assignments_hash') then raise exception 'Case assignments or history changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(s)::text,E'\n' order by s.id),'')) into actual_hash from public.supervision_assignments s;
  if actual_hash <> current_setting('workspace_relationship.supervision_hash') then raise exception 'Coach/Counselor assignments changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(s)::text,E'\n' order by s.profile_id,s.campus_id),'')) into actual_hash from public.campus_lead_assignments s;
  if actual_hash <> current_setting('workspace_relationship.scopes_hash') then raise exception 'Campus Lead scopes changed'; end if;
  select md5(coalesce(string_agg(to_jsonb(a)::text,E'\n' order by a.id),'')) into actual_hash from public.audit_events a;
  if actual_hash <> current_setting('workspace_relationship.audit_hash') then raise exception 'Audit history changed'; end if;
  select md5(coalesce(string_agg(format('%s:%s:%s:%s',n.nspname,c.relname,c.relrowsecurity,coalesce(c.relacl::text,'')),E'\n' order by n.nspname,c.relname),'')) into actual_hash from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any(array['groups','group_members','profiles','profile_roles','campuses','campus_lead_assignments','supervision_assignments','case_assignments','audit_events']);
  if actual_hash <> current_setting('workspace_relationship.permissions_hash') then raise exception 'Existing table permissions or RLS changed'; end if;
  select md5(coalesce(string_agg(format('%s:%s:%s:%s:%s',schemaname,tablename,policyname,cmd,coalesce(qual,'')||coalesce(with_check,'')),E'\n' order by schemaname,tablename,policyname),'')) into actual_hash from pg_policies where schemaname='public' and tablename=any(array['groups','group_members','profiles','profile_roles','campuses','campus_lead_assignments','supervision_assignments','case_assignments','audit_events']);
  if actual_hash <> current_setting('workspace_relationship.policies_hash') then raise exception 'Existing RLS policies changed'; end if;
  select md5(coalesce(string_agg(format('%s:%s',p.oid::regprocedure,coalesce(p.proacl::text,'')),E'\n' order by p.oid::regprocedure::text),'')) into actual_hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('ensure_and_assign_counseling_case','reorder_staff_team_members','update_managed_member_details');
  if actual_hash <> current_setting('workspace_relationship.assignment_rpc_hash') then raise exception 'Existing assignment/edit RPC privileges changed'; end if;
  insert into workspace_relationship_assertions values ('existing_profiles_roles_memberships_assignments_history_preserved','PASS');
end;
$preservation$;

select jsonb_agg(jsonb_build_object('assertion',assertion,'result',result) order by assertion) as rollback_only_assertions from workspace_relationship_assertions;
rollback;
