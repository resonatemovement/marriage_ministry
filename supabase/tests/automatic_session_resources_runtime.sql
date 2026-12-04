-- DEV rollback-only verifier for Page defaults and automatic Session Resources.
-- Auth users, Sessions, Resources, Cases, Homework rows and snapshots are synthetic;
-- every row is rolled back at the end of this transaction.
begin;

do $verify$
declare
  admin_id uuid := gen_random_uuid();
  partner_a_id uuid := gen_random_uuid();
  partner_b_id uuid := gen_random_uuid();
  fixture_couple_group_id uuid := gen_random_uuid();
  fixture_case_id uuid;
  fixture_session_id uuid;
  fixture_empty_session_id uuid;
  fixture_homework_id uuid;
  fixture_homework_version_id uuid;
  fixture_assignment_id uuid;
  fixture_revision_id uuid;
  fixture_case_session_id uuid;
  fixture_resources_only_case_session_id uuid;
  fixture_empty_case_session_id uuid;
  page_default_id uuid := gen_random_uuid();
  page_optional_id uuid := gen_random_uuid();
  invalid_video_id uuid := gen_random_uuid();
  library_block_id uuid := gen_random_uuid();
  unpublished_library_block_id uuid := gen_random_uuid();
  fixture_resource_id uuid := gen_random_uuid();
  fixture_resource_version_id uuid := gen_random_uuid();
  fixture_unpublished_resource_id uuid := gen_random_uuid();
  option_count integer;
  snapshot_count integer;
  failure text;
begin
  insert into auth.users
    (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
     raw_app_meta_data, raw_user_meta_data)
  values
    (admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'session-resource-admin-' || admin_id::text || '@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb),
    (partner_a_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'session-resource-couple-a-' || partner_a_id::text || '@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb),
    (partner_b_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'session-resource-couple-b-' || partner_b_id::text || '@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb);
  update public.profiles set status = 'active' where id in (admin_id, partner_a_id, partner_b_id);
  insert into public.profile_roles(profile_id, role)
  values (admin_id, 'admin'), (partner_a_id, 'couple'), (partner_b_id, 'couple');
  perform set_config('request.jwt.claim.sub', admin_id::text, true);

  insert into public.groups(id, group_type, name) values (fixture_couple_group_id, 'couple', 'Automatic Session Resource rollback verifier');
  insert into public.group_members(group_id, profile_id) values (fixture_couple_group_id, partner_a_id), (fixture_couple_group_id, partner_b_id);
  insert into public.counseling_cases(couple_group_id, created_by, status)
  values (fixture_couple_group_id, admin_id, 'active') returning id into fixture_case_id;

  -- Avoid consuming the Session identity sequence during this rollback-only verifier.
  insert into public.sessions(sequence_number, title, status, created_by)
    overriding system value
  values (8000000000000000000, 'Automatic Resource Rollback Verifier', 'published', admin_id)
  returning id into fixture_session_id;
  insert into public.sessions(sequence_number, title, status, created_by)
    overriding system value
  values (8000000000000000001, 'Empty Session Rollback Verifier', 'published', admin_id)
  returning id into fixture_empty_session_id;

  insert into public.resources(id, title, category, created_by, updated_by)
  values (fixture_resource_id, 'Automatic PDF rollback verifier', 'document', admin_id, admin_id);
  insert into public.resource_versions(id, resource_id, version_number, storage_path,
    original_filename, mime_type, size_bytes, uploaded_by)
  values (fixture_resource_version_id, fixture_resource_id, 1,
    fixture_resource_id::text || '/' || fixture_resource_version_id::text || '/fixture.pdf',
    'fixture.pdf', 'application/pdf', 1, admin_id);
  update public.resources set current_version_id = fixture_resource_version_id where id = fixture_resource_id;
  insert into public.resources(id, title, category, created_by, updated_by)
  values (fixture_unpublished_resource_id, 'Unpublished Resource rollback verifier', 'document', admin_id, admin_id);

  insert into public.session_material_blocks(session_id, block_type, position, title, rich_text_content, is_recommended)
  values
    (fixture_session_id, 'rich_text', 10, 'Default Page', '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb, true),
    (fixture_session_id, 'rich_text', 20, 'Optional Page', '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb, false);
  -- Capture the deterministic Page IDs without depending on generated ordering.
  select block.id into page_default_id from public.session_material_blocks block where block.session_id = fixture_session_id and block.position = 10;
  select block.id into page_optional_id from public.session_material_blocks block where block.session_id = fixture_session_id and block.position = 20;
  insert into public.session_material_blocks(session_id, block_type, position, url)
  values (fixture_session_id, 'video_link', 30, 'https://example.org/resource');
  insert into public.session_material_blocks(session_id, block_type, position, url)
  values (fixture_session_id, 'video_link', 40, 'ftp://invalid.example/resource');
  select block.id into invalid_video_id from public.session_material_blocks block where block.session_id = fixture_session_id and block.position = 40;
  insert into public.session_material_blocks(session_id, block_type, position, resource_id, resource_category)
  values (fixture_session_id, 'library_resource', 50, fixture_resource_id, 'document');
  select block.id into library_block_id from public.session_material_blocks block where block.session_id = fixture_session_id and block.position = 50;
  insert into public.session_material_blocks(session_id, block_type, position, resource_id, resource_category)
  values (fixture_session_id, 'library_resource', 60, fixture_unpublished_resource_id, 'document');
  select block.id into unpublished_library_block_id from public.session_material_blocks block where block.session_id = fixture_session_id and block.position = 60;

  insert into public.homeworks(session_id) values (fixture_session_id) returning id into fixture_homework_id;
  insert into public.homework_versions(homework_id, status, version_number, published_at, created_by)
  values (fixture_homework_id, 'published', 1, now(), admin_id) returning id into fixture_homework_version_id;
  insert into public.homework_assignments(homework_id, counseling_case_id, assigned_by)
  values (fixture_homework_id, fixture_case_id, admin_id) returning id into fixture_assignment_id;
  insert into public.homework_assignment_revisions(homework_assignment_id, homework_version_id)
  values (fixture_assignment_id, fixture_homework_version_id) returning id into fixture_revision_id;

  assert has_function_privilege('authenticated', 'public.get_published_session_material_options()', 'execute'),
    'Authorized scheduling roles lost the options RPC grant';
  assert not has_function_privilege('anon', 'public.get_published_session_material_options()', 'execute'),
    'Anonymous access was granted to the options RPC';
  assert not has_function_privilege('authenticated', 'private.snapshot_selected_session_material(uuid, uuid, uuid[])', 'execute'),
    'Authenticated users must not call the private snapshot helper directly';

  select count(*)::integer into option_count
  from public.get_published_session_material_options() option_row
  where option_row.session_id = fixture_session_id;
  assert option_count = 4, 'Options should contain two Pages and only the valid Video/Link and versioned Library Resource';
  assert not exists (
    select 1 from public.get_published_session_material_options() option_row
    where option_row.session_id = fixture_session_id and option_row.block_id in (invalid_video_id, unpublished_library_block_id)
  ), 'Invalid links and Resources without a current version must not be eligible';
  assert (select is_recommended from public.get_published_session_material_options() option_row where option_row.block_id = page_default_id),
    'Published Page default metadata did not survive the options query';
  assert not (select is_recommended from public.get_published_session_material_options() option_row where option_row.block_id = page_optional_id),
    'An optional Page was incorrectly marked as a default';

  perform set_config('request.jwt.claim.sub', partner_a_id::text, true);
  begin
    perform count(*) from public.get_published_session_material_options();
    raise exception 'Couple access to scheduling options unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    assert failure = 'Not authorized', 'Unexpected unauthorized options response';
  end;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);

  insert into public.case_sessions(counseling_case_id, session_id, actual_sequence, template_sequence_number,
    title, homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by)
  values (fixture_case_id, fixture_session_id, 1, 8000000000000000000, 'Automatic Resource Rollback Verifier', fixture_revision_id,
    now(), now(), now(), admin_id)
  returning id into fixture_case_session_id;
  perform private.snapshot_selected_session_material(fixture_session_id, fixture_case_session_id, array[page_default_id]);
  select count(*)::integer into snapshot_count from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_case_session_id;
  assert snapshot_count = 3, 'Snapshot must contain the selected Page and both eligible automatic Resources exactly once';
  assert (select count(*) = 1 from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_case_session_id and snapshot.source_block_id = page_default_id),
    'The selected default Page was not snapshotted';
  assert not exists (select 1 from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_case_session_id and snapshot.source_block_id = page_optional_id),
    'An unselected optional Page was snapshotted';
  assert (select snapshot.resource_version_id = fixture_resource_version_id from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_case_session_id and snapshot.source_block_id = library_block_id),
    'The current Library Resource version was not pinned';
  assert not exists (select 1 from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_case_session_id and snapshot.source_block_id in (invalid_video_id, unpublished_library_block_id)),
    'An invalid or unpublished Resource was snapshotted';

  begin
    perform private.snapshot_selected_session_material(fixture_session_id, fixture_case_session_id, array[library_block_id]);
    raise exception 'Non-Page selection unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    assert failure = 'Selected Session Page is unavailable', 'Unexpected non-Page selection failure';
  end;
  begin
    perform private.snapshot_selected_session_material(fixture_session_id, fixture_case_session_id, array[page_default_id, page_default_id]);
    raise exception 'Duplicate Page selection unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    assert failure = 'Duplicate Session Page selection', 'Unexpected duplicate-selection failure';
  end;

  update public.case_sessions set status = 'completed', completed_at = now(), completed_by = admin_id where id = fixture_case_session_id;
  insert into public.case_sessions(counseling_case_id, session_id, actual_sequence, template_sequence_number,
    title, homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by)
  values (fixture_case_id, fixture_session_id, 2, 8000000000000000000, 'Resources Only Rollback Verifier', fixture_revision_id,
    now(), now(), now(), admin_id)
  returning id into fixture_resources_only_case_session_id;
  perform private.snapshot_selected_session_material(fixture_session_id, fixture_resources_only_case_session_id, '{}'::uuid[]);
  assert (select count(*) = 2 from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_resources_only_case_session_id),
    'An empty Page selection should still capture each eligible Resource';
  assert not exists (select 1 from public.case_session_material_blocks snapshot where snapshot.case_session_id = fixture_resources_only_case_session_id and snapshot.block_type = 'rich_text'),
    'An empty Page selection unexpectedly captured a Page';

  update public.case_sessions set status = 'completed', completed_at = now(), completed_by = admin_id where id = fixture_resources_only_case_session_id;
  insert into public.case_sessions(counseling_case_id, session_id, actual_sequence, template_sequence_number,
    title, homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by)
  values (fixture_case_id, fixture_empty_session_id, 3, 8000000000000000001, 'Empty Session Rollback Verifier', fixture_revision_id,
    now(), now(), now(), admin_id)
  returning id into fixture_empty_case_session_id;
  begin
    perform private.snapshot_selected_session_material(fixture_empty_session_id, fixture_empty_case_session_id, '{}'::uuid[]);
    raise exception 'Empty selection without Resources unexpectedly succeeded';
  exception when others then
    get stacked diagnostics failure = message_text;
    assert failure = 'Select at least one Session Material Page or ensure an eligible Session Resource is available',
      'Unexpected empty-content validation failure';
  end;
end;
$verify$;

rollback;
