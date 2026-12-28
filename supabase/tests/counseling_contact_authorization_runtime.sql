-- DEV-only role-scoped contact RPC verification. Synthetic records roll back.
begin;

do $catalog$
declare
  contact_function oid := 'public.get_counseling_contact_group(uuid, uuid)'::regprocedure;
  function_result text;
  publication_has_assignments boolean;
begin
  select pg_get_function_result(contact_function) into function_result;
  assert function_result like '%member_position integer%', 'Contact RPC does not expose stored member position';
  assert function_result like '%gender text%' and function_result like '%case_status text%', 'Contact RPC lost existing authorized gender or Case-status fields';
  assert (select prosecdef from pg_proc where oid = contact_function), 'Contact RPC is not SECURITY DEFINER';
  assert (select proconfig @> array['search_path=""'] from pg_proc where oid = contact_function), 'Contact RPC search_path is not empty';
  assert has_function_privilege('authenticated', contact_function, 'EXECUTE'), 'Authenticated role cannot execute contact RPC';
  assert not has_function_privilege('anon', contact_function, 'EXECUTE'), 'Anonymous role can execute contact RPC';
  select exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'case_assignments') into publication_has_assignments;
  assert publication_has_assignments, 'Case assignments are not available to the authorized lifecycle subscription';
end;
$catalog$;

do $setup$
declare
  ids uuid[] := array[
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
    gen_random_uuid()
  ];
  couple_a uuid;
  couple_b uuid;
  assigned_team uuid;
  unassigned_team uuid;
  case_a uuid;
  case_b uuid;
  i integer;
begin
  for i in 1..9 loop
    insert into auth.users
      (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data)
    values (ids[i], '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'contact-rpc-rollback-' || ids[i]::text || '@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb);
    update public.profiles
    set status = 'active', first_name = 'Rollback', last_name = 'Contact ' || i
    where id = ids[i];
    insert into public.profile_roles(profile_id, role)
    values (ids[i], case when i <= 4 then 'couple'::public.app_role when i <= 8 then 'counselor'::public.app_role else 'admin'::public.app_role end);
  end loop;

  insert into public.groups(group_type, name) values ('couple', 'Contact RPC rollback Couple A') returning id into couple_a;
  insert into public.groups(group_type, name) values ('couple', 'Contact RPC rollback Couple B') returning id into couple_b;
  insert into public.group_members(group_id, profile_id, member_position) values (couple_a, ids[1], 1), (couple_a, ids[2], 2), (couple_b, ids[3], 1), (couple_b, ids[4], 2);

  insert into public.groups(group_type, name) values ('counselor_team', 'Contact RPC rollback assigned team') returning id into assigned_team;
  insert into public.groups(group_type, name) values ('counselor_team', 'Contact RPC rollback unassigned team') returning id into unassigned_team;
  insert into public.group_members(group_id, profile_id, member_position) values (assigned_team, ids[5], 2), (assigned_team, ids[6], 1), (unassigned_team, ids[7], 1), (unassigned_team, ids[8], 2);

  insert into public.counseling_cases(couple_group_id, created_by, status)
  values (couple_a, ids[9], 'active') returning id into case_a;
  insert into public.counseling_cases(couple_group_id, created_by, status)
  values (couple_b, ids[9], 'active') returning id into case_b;
  insert into public.case_assignments(counseling_case_id, assigned_group_id, assignment_type, assigned_by)
  values (case_a, assigned_team, 'counselor', ids[9]);

  perform set_config('contact_rpc_test.ctx', jsonb_build_object(
    'couple_a', couple_a, 'couple_b', couple_b,
    'assigned_team', assigned_team, 'case_a', case_a, 'case_b', case_b,
    'assigned_counselor', ids[5], 'unassigned_counselor', ids[7], 'couple_member', ids[1],
    'member_position_one', ids[6], 'member_position_two', ids[5]
  )::text, true);
end;
$setup$;

set local role authenticated;

do $authorization$
declare
  ctx jsonb := current_setting('contact_rpc_test.ctx')::jsonb;
  visible_count integer;
begin
  -- Assigned Counselor can read the Couple attached to the assigned case only.
  perform set_config('request.jwt.claim.sub', ctx->>'assigned_counselor', true);
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'couple_a')::uuid);
  assert visible_count = 2, 'Assigned Counselor could not read the assigned Couple contact';
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'couple_b')::uuid);
  assert visible_count = 0, 'Assigned Counselor could read another Couple through the assigned case';
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_b')::uuid, (ctx->>'couple_b')::uuid);
  assert visible_count = 0, 'Assigned Counselor could read an unassigned case';

  -- Membership in a different Counselor team does not grant case access.
  perform set_config('request.jwt.claim.sub', ctx->>'unassigned_counselor', true);
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'couple_a')::uuid);
  assert visible_count = 0, 'Unassigned Counselor could read the Couple contact';

  -- A Couple may read the active Counselor-of-record, not other Couples.
  perform set_config('request.jwt.claim.sub', ctx->>'couple_member', true);
  select count(*) into visible_count from public.case_assignments where counseling_case_id = (ctx->>'case_a')::uuid;
  assert visible_count = 1, 'Assigned Couple cannot receive its case-scoped assignment invalidation row';
  select count(*) into visible_count from public.case_assignments where counseling_case_id = (ctx->>'case_b')::uuid;
  assert visible_count = 0, 'Couple can receive another case assignment row';
  select count(*) into visible_count from public.get_current_couple_case_counselor();
  assert visible_count = 1, 'Assigned Couple could not resolve its Counselor-of-record';
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'assigned_team')::uuid);
  assert visible_count = 2, 'Assigned Couple could not read the Counselor contact';
  assert (select array_agg(member_position order by member_position) from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'assigned_team')::uuid)) = array[1, 2], 'Assigned Couple did not receive persisted Counselor member order';
  assert (select array_agg(member_id order by member_position) from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'assigned_team')::uuid)) = array[(ctx->>'member_position_one')::uuid, (ctx->>'member_position_two')::uuid], 'Counselor member order does not match the stored seat order';
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_a')::uuid, (ctx->>'couple_b')::uuid);
  assert visible_count = 0, 'Couple could read another Couple through its own case';
  select count(*) into visible_count from public.get_counseling_contact_group((ctx->>'case_b')::uuid, (ctx->>'couple_b')::uuid);
  assert visible_count = 0, 'Couple could read an unrelated Couple case';
end;
$authorization$;

rollback;
