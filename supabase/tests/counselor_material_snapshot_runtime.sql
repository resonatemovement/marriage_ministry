-- DEV-only rollback verifier for the immutable Counselor Material lifecycle.
-- Uses existing DEV IDs inside one transaction and rolls every version,
-- page, snapshot, temporary case-session, and status update back.
begin;

do $verify$
declare
  admin_id uuid;
  couple_id uuid;
  assigned_counselor_id uuid;
  unassigned_counselor_id uuid;
  test_case_id uuid;
  no_material_case_id uuid;
  session_a_id uuid;
  session_b_id uuid;
  revision_id uuid;
  assigned_group_id uuid;
  test_case_session_id uuid;
  next_case_session_id uuid;
  no_material_case_session_id uuid;
  draft_state jsonb;
  snapshot jsonb;
  page_a uuid := 'a73d4b98-c0f6-4e9b-ae3e-0a58bb634124';
  page_b uuid := 'a73d4b98-c0f6-4e9b-ae3e-0a58bb634125';
  page_json jsonb;
  saved_count integer;
  error_message text;
begin
  assert to_regclass('public.session_counselor_material_versions') is not null;
  assert to_regclass('public.session_counselor_material_pages') is not null;
  assert to_regclass('public.case_session_counselor_material_snapshots') is not null;
  assert (select relrowsecurity from pg_class where oid = 'public.session_counselor_material_versions'::regclass);
  assert (select relrowsecurity from pg_class where oid = 'public.session_counselor_material_pages'::regclass);
  assert (select relrowsecurity from pg_class where oid = 'public.case_session_counselor_material_snapshots'::regclass);
  assert has_table_privilege('authenticated', 'public.case_session_counselor_material_snapshots', 'select');
  assert not has_table_privilege('authenticated', 'public.case_session_counselor_material_snapshots', 'insert');
  assert not has_table_privilege('authenticated', 'public.case_session_counselor_material_snapshots', 'update');
  assert has_function_privilege('authenticated', 'public.get_case_session_counselor_material_snapshot(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.get_case_session_counselor_material_snapshot(uuid)', 'execute');
  assert not has_function_privilege('authenticated', 'private.current_user_can_view_counselor_material_case(uuid)', 'execute');
  assert exists (
    select 1 from pg_trigger
    where tgrelid = 'public.case_sessions'::regclass
      and tgname = 'snapshot_counselor_material_on_case_session_activation'
      and not tgisinternal
  );

  select p.id into admin_id
  from public.profiles p join public.profile_roles r on r.profile_id = p.id
  where p.status = 'active' and r.role in ('admin', 'super_admin')
    and not exists (select 1 from public.profile_roles couple_role where couple_role.profile_id = p.id and couple_role.role = 'couple')
  order by p.id limit 1;
  select c.id into test_case_id
  from public.counseling_cases c
  where c.closed_at is null and c.status = 'matched'
    and not exists (select 1 from public.case_sessions cs where cs.counseling_case_id = c.id)
    and exists (
      select 1 from public.case_assignments assignment
      join public.groups assigned_team on assigned_team.id = assignment.assigned_group_id and assigned_team.active
      join public.group_members member on member.group_id = assigned_team.id and member.ended_at is null
      join public.profiles member_profile on member_profile.id = member.profile_id and member_profile.status = 'active'
      join public.profile_roles member_role on member_role.profile_id = member_profile.id and member_role.role in ('counselor', 'coach', 'campus_lead')
      where assignment.counseling_case_id = c.id and assignment.assignment_type = 'counselor' and assignment.ended_at is null
        and not exists (select 1 from public.profile_roles couple_role where couple_role.profile_id = member_profile.id and couple_role.role = 'couple')
    )
  order by c.id limit 1;
  select c.id into no_material_case_id
  from public.counseling_cases c
  where c.closed_at is null and c.status = 'matched' and c.id <> test_case_id
    and not exists (select 1 from public.case_sessions cs where cs.counseling_case_id = c.id)
  order by c.id limit 1;
  select session.id into session_a_id from public.sessions session
  where session.status <> 'archived'
    and not exists (select 1 from public.session_counselor_material_versions version where version.session_id = session.id)
  order by session.sequence_number limit 1;
  select session.id into session_b_id from public.sessions session
  where session.status <> 'archived' and session.id <> session_a_id
    and not exists (select 1 from public.session_counselor_material_versions version where version.session_id = session.id)
  order by session.sequence_number limit 1;
  select id into revision_id from public.homework_assignment_revisions order by id limit 1;
  assert admin_id is not null, 'No active non-Couple Admin is available for rollback verification';
  assert test_case_id is not null and no_material_case_id is not null, 'Two matched DEV cases without Sessions are required';
  assert session_a_id is not null and session_b_id is not null, 'Two non-archived DEV Sessions are required';
  assert revision_id is not null, 'A Homework assignment revision is required for a temporary case-session row';

  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  page_json := jsonb_build_array(jsonb_build_object(
    'id', page_a, 'title', 'Rollback-only Counselor Material',
    'richTextContent', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Snapshot version one')))
    ))
  ));
  draft_state := public.save_counselor_material_draft(session_a_id, null, page_json, true);
  assert draft_state -> 'publishedPages' = page_json,
    'Publication response did not expose its saved published baseline';
  draft_state := public.get_counselor_material_draft(session_a_id);
  assert draft_state -> 'publishedPages' = page_json,
    'Draft query did not expose the latest published comparison baseline';
  assert (select count(*) = 2 from public.session_counselor_material_versions where session_id = session_a_id),
    'Initial publication did not create exactly one published version and one draft';

  -- A no-change Save Draft followed by a direct no-op publish attempt must not
  -- create another publication or mutate version history.
  draft_state := public.save_counselor_material_draft(
    session_a_id, (draft_state ->> 'draftId')::uuid, draft_state -> 'pages', false
  );
  begin
    perform public.save_counselor_material_draft(
      session_a_id, (draft_state ->> 'draftId')::uuid, draft_state -> 'pages', true
    );
    raise exception 'Identical Counselor Material publication unexpectedly succeeded';
  exception when others then
    get stacked diagnostics error_message = message_text;
    assert error_message = 'Counselor Material has no unpublished changes.',
      'No-op publication returned an unexpected error';
  end;
  assert (select count(*) = 2 from public.session_counselor_material_versions where session_id = session_a_id),
    'No-op publication changed version history';
  assert (select count(*) = 1 from public.session_counselor_material_versions where session_id = session_a_id and status = 'published'),
    'No-op publication created another published version';
  select assignment.assigned_group_id into assigned_group_id from public.case_assignments assignment
  where assignment.counseling_case_id = test_case_id and assignment.assignment_type = 'counselor' and assignment.ended_at is null;
  select m.profile_id into assigned_counselor_id
  from public.group_members m
  join public.groups assigned_team on assigned_team.id = m.group_id and assigned_team.active
  join public.profiles p on p.id = m.profile_id and p.status = 'active'
  join public.profile_roles role_row on role_row.profile_id = p.id and role_row.role in ('counselor', 'coach', 'campus_lead')
  where m.group_id = assigned_group_id and m.ended_at is null
    and not exists (select 1 from public.profile_roles couple_role where couple_role.profile_id = p.id and couple_role.role = 'couple')
  order by m.profile_id limit 1;
  assert assigned_counselor_id is not null, 'No eligible assigned Counselor-of-record team member is available';

  select id into couple_id from public.profiles p
  join public.profile_roles role_row on role_row.profile_id = p.id and role_row.role = 'couple'
  where p.status = 'active' order by p.id limit 1;
  select p.id into unassigned_counselor_id
  from public.profiles p join public.profile_roles role_row on role_row.profile_id = p.id
  where p.status = 'active' and role_row.role in ('counselor', 'coach', 'campus_lead')
    and not exists (select 1 from public.profile_roles couple_role where couple_role.profile_id = p.id and couple_role.role = 'couple')
    and not exists (select 1 from public.group_members member where member.profile_id = p.id and member.group_id = assigned_group_id and member.ended_at is null)
  order by p.id limit 1;
  assert couple_id is not null and unassigned_counselor_id is not null, 'Couple and unassigned Counselor identities are required for access checks';

  update public.counseling_cases set status = 'active' where id = test_case_id;
  insert into public.case_sessions(
    counseling_case_id, session_id, actual_sequence, template_sequence_number, title,
    homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by
  ) select test_case_id, session_a_id, 1, session.sequence_number, session.title,
      revision_id, now(), now(), now(), admin_id
    from public.sessions session where session.id = session_a_id
    returning id into test_case_session_id;
  select pages into snapshot from public.case_session_counselor_material_snapshots where case_session_id = test_case_session_id;
  assert snapshot -> 0 ->> 'id' = page_a::text and snapshot -> 0 -> 'richTextContent' @> '{"content":[{"content":[{"text":"Snapshot version one"}]}]}',
    'Activation did not snapshot the published page and Rich Text content';

  -- New publication is independent: it must not rewrite the active case-session snapshot.
  page_json := jsonb_build_array(jsonb_build_object(
    'id', page_a, 'title', 'Newly published title',
    'richTextContent', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Snapshot version two')))
    ))
  ));
  draft_state := public.save_counselor_material_draft(session_a_id, (draft_state ->> 'draftId')::uuid, page_json, true);
  assert (select count(*) = 3 from public.session_counselor_material_versions where session_id = session_a_id),
    'A meaningful edit did not create exactly one additional published version and draft';
  assert (select count(*) = 2 from public.session_counselor_material_versions where session_id = session_a_id and status = 'published'),
    'A meaningful edit did not publish exactly one additional version';
  select pages into snapshot from public.case_session_counselor_material_snapshots where case_session_id = test_case_session_id;
  assert snapshot -> 0 ->> 'title' = 'Rollback-only Counselor Material'
    and snapshot -> 0 -> 'richTextContent' @> '{"content":[{"content":[{"text":"Snapshot version one"}]}]}',
    'Publishing a newer version changed the existing snapshot';

  -- Only a future activation receives the newer publication.
  update public.case_sessions set status = 'completed', completed_at = now(), completed_by = admin_id where id = test_case_session_id;
  insert into public.case_sessions(
    counseling_case_id, session_id, actual_sequence, template_sequence_number, title,
    homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by
  ) select test_case_id, session_a_id, 2, session.sequence_number, session.title,
      revision_id, now(), now(), now(), admin_id
    from public.sessions session where session.id = session_a_id
    returning id into next_case_session_id;
  select pages into snapshot from public.case_session_counselor_material_snapshots where case_session_id = next_case_session_id;
  assert snapshot -> 0 ->> 'title' = 'Newly published title'
    and snapshot -> 0 -> 'richTextContent' @> '{"content":[{"content":[{"text":"Snapshot version two"}]}]}',
    'A future activation did not capture the latest published version';

  -- A case session activated with no publication remains empty after later publication.
  insert into public.case_sessions(
    counseling_case_id, session_id, actual_sequence, template_sequence_number, title,
    homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by
  ) select no_material_case_id, session_b_id, 1, session.sequence_number, session.title,
      revision_id, now(), now(), now(), admin_id
    from public.sessions session where session.id = session_b_id
    returning id into no_material_case_session_id;
  assert not exists (select 1 from public.case_session_counselor_material_snapshots where case_session_id = no_material_case_session_id),
    'Activation without published material unexpectedly created a snapshot';
  page_json := jsonb_build_array(jsonb_build_object(
    'id', page_b, 'title', 'Published too late',
    'richTextContent', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Not backfilled')))
    ))
  ));
  perform public.save_counselor_material_draft(session_b_id, null, page_json, true);
  assert not exists (select 1 from public.case_session_counselor_material_snapshots where case_session_id = no_material_case_session_id),
    'Later publication backfilled a previously activated case session';

  -- The DB read RPC enforces assigned team membership; Couple and unassigned users are denied.
  perform set_config('request.jwt.claim.sub', assigned_counselor_id::text, true);
  snapshot := public.get_case_session_counselor_material_snapshot(next_case_session_id);
  assert snapshot -> 'pages' -> 0 ->> 'title' = 'Newly published title', 'Assigned Counselor cannot read the active snapshot';
  perform set_config('request.jwt.claim.sub', unassigned_counselor_id::text, true);
  begin
    perform public.get_case_session_counselor_material_snapshot(next_case_session_id);
    raise exception 'Unassigned Counselor unexpectedly accessed private material';
  exception when others then
    get stacked diagnostics error_message = message_text;
    assert error_message = 'Not authorized', 'Unassigned Counselor denial returned an unexpected error';
  end;
  perform set_config('request.jwt.claim.sub', couple_id::text, true);
  begin
    perform public.get_case_session_counselor_material_snapshot(next_case_session_id);
    raise exception 'Couple unexpectedly accessed private material';
  exception when others then
    get stacked diagnostics error_message = message_text;
    assert error_message = 'Not authorized', 'Couple denial returned an unexpected error';
  end;

  -- Published records cannot be edited or deleted, even by the table owner path.
  begin
    update public.session_counselor_material_pages set title = 'tampered'
    where version_id = (snapshot ->> 'sourceVersionId')::uuid;
    raise exception 'Published Counselor Material page mutation unexpectedly succeeded';
  exception when others then
    get stacked diagnostics error_message = message_text;
    assert error_message like 'Published Counselor Material pages are immutable%', 'Published page mutation was not blocked';
  end;

  raise notice 'Counselor Material snapshot, publication, authorization, and immutability rollback checks passed.';
end;
$verify$;

rollback;
