-- DEV-only rollback verifier. All synthetic Auth and Homework records roll back.
begin;

-- Worker ACL coverage uses the current recipient-scoped claim API. The
-- full delivery, retry, recovery, and webhook flow is exercised in
-- homework_completion_recipient_delivery_runtime.sql.
do $completion_notification_migration_security$
begin
  assert exists (select 1 from pg_catalog.pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='in_app_notifications'),
    'In-app notification table is not in the existing Realtime publication';
  assert (select relrowsecurity from pg_catalog.pg_class relation
    join pg_catalog.pg_namespace namespace on namespace.oid=relation.relnamespace
    where namespace.nspname='public' and relation.relname='in_app_notifications'),
    'In-app notification recipient RLS is not enabled';
  assert has_function_privilege('authenticated',
    'public.list_in_app_notification_page(uuid,timestamp with time zone,uuid,integer)', 'execute'),
    'Authenticated recipient lost notification-page access';
  assert not has_function_privilege('anon',
    'public.list_in_app_notification_page(uuid,timestamp with time zone,uuid,integer)', 'execute'),
    'Anonymous notification-page access is enabled';
  assert not has_table_privilege('anon','public.in_app_notifications','select'),
    'Anonymous users have direct in-app notification read access';
  assert has_function_privilege('service_role',
    'public.claim_due_homework_completion_recipient_deliveries(integer)', 'execute'),
    'Service worker lost recipient-scoped claim access';
  assert not has_function_privilege('service_role',
    'public.claim_due_homework_completion_notifications(integer)', 'execute'),
    'Obsolete cycle-wide claim RPC remains executable';
  assert not exists (select 1 from public.in_app_notifications
    where notification_type='homework_completed'),
    'Migration unexpectedly backfilled historical Homework completion notices';
end;
$completion_notification_migration_security$;

do $setup$
declare
  ids uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  couple_group uuid;
  counselor_group uuid;
  unrelated_counselor_group uuid;
  case_id uuid;
  session_id uuid;
  homework_id uuid;
  version_id uuid;
  left_block uuid;
  right_block uuid;
  left_optional_block uuid;
  right_optional_block uuid;
  left_snapshot uuid;
  right_snapshot uuid;
  left_optional_snapshot uuid;
  right_optional_snapshot uuid;
  left_id_one uuid := gen_random_uuid();
  right_id_one uuid := gen_random_uuid();
  left_id_two uuid := gen_random_uuid();
  right_id_two uuid := gen_random_uuid();
  optional_id uuid := gen_random_uuid();
  assignment_id uuid;
  revision_id uuid;
  progress_a uuid;
  progress_b uuid;
  group_id uuid := gen_random_uuid();
  optional_group_id uuid := gen_random_uuid();
  payload_a jsonb;
  payload_b jsonb;
  failure text;
  i integer;
begin
  for i in 1..7 loop
    insert into auth.users
      (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data)
    values (ids[i], '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'paired-response-rollback-' || ids[i]::text || '@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb);
    update public.profiles set status = 'active', first_name = 'Rollback', last_name = 'Verifier ' || i,
      campus_id = case when i >= 4 then (select campus.id from public.campuses campus where campus.active order by campus.id limit 1) else campus_id end
    where id = ids[i];
    insert into public.profile_roles(profile_id, role)
    values (ids[i], case when i = 1 then 'super_admin'::public.app_role when i <= 3 then 'couple'::public.app_role else 'counselor'::public.app_role end);
  end loop;
  insert into public.groups(group_type, name) values ('couple', 'Paired response rollback verifier') returning id into couple_group;
  insert into public.group_members(group_id, profile_id, member_position)
  values (couple_group, ids[2], 1), (couple_group, ids[3], 2);
  insert into public.groups(group_type, name) values ('counselor_team', 'Paired response assigned Counselor rollback verifier') returning id into counselor_group;
  insert into public.group_members(group_id, profile_id) values (counselor_group, ids[4]), (counselor_group, ids[5]);
  insert into public.groups(group_type, name) values ('coach_team', 'Paired response supervising Coach rollback verifier') returning id into unrelated_counselor_group;
  delete from public.profile_roles where profile_id in (ids[6], ids[7]) and role = 'counselor';
  insert into public.profile_roles(profile_id, role) values (ids[6], 'coach'), (ids[7], 'coach');
  insert into public.group_members(group_id, profile_id) values (unrelated_counselor_group, ids[6]), (unrelated_counselor_group, ids[7]);
  insert into public.supervision_assignments(coach_group_id, counselor_group_id, assigned_by)
  values (unrelated_counselor_group, counselor_group, ids[1]);
  insert into public.counseling_cases(couple_group_id, created_by, status) values (couple_group, ids[1], 'active') returning id into case_id;
  insert into public.case_assignments(counseling_case_id, assigned_group_id, assignment_type, assigned_by)
  values (case_id, counselor_group, 'counselor', ids[1]) returning id into assignment_id;
  insert into public.sessions(title, created_by) values ('Paired response rollback verifier', ids[1]) returning id into session_id;
  insert into public.homeworks(session_id) values (session_id) returning id into homework_id;
  insert into public.homework_versions(homework_id, status, created_by) values (homework_id, 'draft', ids[1]) returning id into version_id;
  insert into public.homework_blocks(homework_id) values (homework_id) returning id into left_block;
  insert into public.homework_blocks(homework_id) values (homework_id) returning id into right_block;
  insert into public.homework_blocks(homework_id) values (homework_id) returning id into left_optional_block;
  insert into public.homework_blocks(homework_id) values (homework_id) returning id into right_optional_block;
  insert into public.homework_version_blocks(homework_version_id, homework_block_id, block_type, position, title, description, rich_text_content)
  values (version_id, left_block, 'long_answer', 0, 'Left', jsonb_build_object('kind','side_by_side_response','groupId',group_id,'side','left','instructions','','leftHeading','Left','rightHeading','Right','bothRequired',true,'responseMode','paired_rows_v1')::text, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Pair"}]}]}'::jsonb) returning id into left_snapshot;
  insert into public.homework_version_blocks(homework_version_id, homework_block_id, block_type, position, title, description, rich_text_content)
  values (version_id, right_block, 'long_answer', 1, 'Right', jsonb_build_object('kind','side_by_side_response','groupId',group_id,'side','right','instructions','','leftHeading','Left','rightHeading','Right','bothRequired',true,'responseMode','paired_rows_v1')::text, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Pair"}]}]}'::jsonb) returning id into right_snapshot;
  insert into public.homework_version_blocks(homework_version_id, homework_block_id, block_type, position, title, description, rich_text_content)
  values (version_id, left_optional_block, 'long_answer', 2, 'Optional left', jsonb_build_object('kind','side_by_side_response','groupId',optional_group_id,'side','left','instructions','','leftHeading','Optional left','rightHeading','Optional right','bothRequired',false,'responseMode','paired_rows_v1')::text, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Optional"}]}]}'::jsonb) returning id into left_optional_snapshot;
  insert into public.homework_version_blocks(homework_version_id, homework_block_id, block_type, position, title, description, rich_text_content)
  values (version_id, right_optional_block, 'long_answer', 3, 'Optional right', jsonb_build_object('kind','side_by_side_response','groupId',optional_group_id,'side','right','instructions','','leftHeading','Optional left','rightHeading','Optional right','bothRequired',false,'responseMode','paired_rows_v1')::text, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Optional"}]}]}'::jsonb) returning id into right_optional_snapshot;
  perform set_config('paired_response_test.ctx', jsonb_build_object('admin',ids[1],'a',ids[2],'b',ids[3],'counselor',ids[4],'counselor_second',ids[5],'unassigned_counselor',ids[6],'unassigned_counselor_second',ids[7], 'homework',homework_id,'version',version_id,'case',case_id,'session',session_id,'left',left_snapshot,'right',right_snapshot,'left_optional',left_optional_snapshot,'right_optional',right_optional_snapshot, 'id1',left_id_one,'id2',left_id_two,'optional_id',optional_id, 'counselor_group',counselor_group,'unassigned_group',unrelated_counselor_group,'case_assignment',assignment_id)::text, true);
  assert private.homework_side_by_side_pair_is_valid(version_id, group_id::text), 'Required paired block snapshot is invalid';
  assert private.homework_side_by_side_pair_is_valid(version_id, optional_group_id::text), 'Optional paired block snapshot is invalid';
end;
$setup$;

-- Test-only SECURITY DEFINER helper can read the deliberately private claim
-- snapshot, then exercise the actual service-role prepare/start RPC contract.
set local role authenticated;

do $authorize_and_assign$
declare
  ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
  assignment_id uuid;
  revision_id uuid;
begin
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  perform public.publish_homework_version((ctx->>'version')::uuid);
  assignment_id := public.assign_homework((ctx->>'homework')::uuid, (ctx->>'case')::uuid, (ctx->>'version')::uuid);
  select id into revision_id from public.homework_assignment_revisions where homework_assignment_id=assignment_id and ended_at is null;
  ctx := ctx || jsonb_build_object(
    'progress_a',(select id from public.homework_participant_progress where assignment_revision_id=revision_id and profile_id=(ctx->>'a')::uuid),
    'progress_b',(select id from public.homework_participant_progress where assignment_revision_id=revision_id and profile_id=(ctx->>'b')::uuid),
    'homework_assignment',assignment_id);
  perform set_config('paired_response_test.ctx', ctx::text, true);
end;
$authorize_and_assign$;

reset role;

do $link_case_session$
declare
  ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
  case_session_id uuid;
begin
  insert into public.case_sessions(counseling_case_id, session_id, actual_sequence, template_sequence_number,
    title, homework_assignment_revision_id, material_released_at, homework_released_at, activated_at, activated_by)
  values ((ctx->>'case')::uuid, (ctx->>'session')::uuid, 1, 1, 'Paired response rollback session',
    (select id from public.homework_assignment_revisions where homework_assignment_id=
      (select id from public.homework_assignments where homework_id=(ctx->>'homework')::uuid and counseling_case_id=(ctx->>'case')::uuid and unassigned_at is null)
      and ended_at is null), now(), now(), now(), (ctx->>'admin')::uuid)
  returning id into case_session_id;
  ctx := ctx || jsonb_build_object('case_session', case_session_id);
  perform set_config('paired_response_test.ctx', ctx::text, true);
  assert exists (
    select 1
    from public.homework_participant_progress progress
    join public.homework_assignment_revisions revision on revision.id = progress.assignment_revision_id
    join public.homework_assignments assignment on assignment.id = revision.homework_assignment_id
    join public.case_sessions session on session.homework_assignment_revision_id = revision.id
      and session.counseling_case_id = assignment.counseling_case_id
    where progress.profile_id = (ctx->>'a')::uuid
      and assignment.homework_id = (ctx->>'homework')::uuid
      and session.session_id = (ctx->>'session')::uuid
  ), 'Synthetic submission fixture is not linked to its current Homework revision and Session';
end;
$link_case_session$;

set local role authenticated;

do $participant_checks$
declare
  ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
  a uuid := (ctx->>'a')::uuid;
  b uuid := (ctx->>'b')::uuid;
  pa uuid := (ctx->>'progress_a')::uuid;
  pb uuid := (ctx->>'progress_b')::uuid;
  left_block uuid := (ctx->>'left')::uuid;
  right_block uuid := (ctx->>'right')::uuid;
  left_optional uuid := (ctx->>'left_optional')::uuid;
  right_optional uuid := (ctx->>'right_optional')::uuid;
  payload jsonb;
  resubmission jsonb;
  review jsonb;
  err text;
  notification_count integer;
  cycle_one_id uuid;
  rejected boolean;
begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  payload := jsonb_build_object(left_block::text, (jsonb_build_object('version',1,'rows',jsonb_build_array(
      jsonb_build_object('id',ctx->>'id1','value',E'line one\nline two'), jsonb_build_object('id',ctx->>'id2','value','left two'))))::text,
    right_block::text, (jsonb_build_object('version',1,'rows',jsonb_build_array(
      jsonb_build_object('id',ctx->>'id1','value','right one'), jsonb_build_object('id',ctx->>'id2','value','right two'))))::text,
    left_optional::text, (jsonb_build_object('version',1,'rows',jsonb_build_array(jsonb_build_object('id',ctx->>'optional_id','value',''))))::text,
    right_optional::text, (jsonb_build_object('version',1,'rows',jsonb_build_array(jsonb_build_object('id',ctx->>'optional_id','value',''))))::text);
  assert public.persist_participant_homework(pa, payload, 'save') = 'in_progress', 'Paired response draft did not persist';
  assert (select answer_text::jsonb #>> '{rows,0,value}' = E'line one\nline two' from public.homework_answers where participant_progress_id=pa and homework_version_block_id=left_block), 'Multiline paired response was not persisted';
  begin
    perform public.persist_participant_homework(pa, jsonb_set(payload, array[left_block::text], to_jsonb('{"version":1,"rows":[{"id":"malformed","value":"only one"}]}'::text)), 'save');
    raise exception 'Expected mismatched paired row rejection';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'Side-by-Side responses are invalid' then raise; end if;
  end;
  begin
    perform public.persist_participant_homework(pa, jsonb_set(payload, array[right_block::text], to_jsonb(jsonb_build_object('version',1,'rows',jsonb_build_array(jsonb_build_object('id',ctx->>'id1','value','right one'),jsonb_build_object('id',ctx->>'id2','value','')))::text)), 'submit');
    raise exception 'Expected incomplete required pair rejection';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'Every required Side-by-Side response pair needs both meaningful answers' then raise; end if;
  end;
  assert public.persist_participant_homework(pa, payload, 'submit') = 'submitted', 'Complete paired responses did not submit';
  assert not exists (select 1 from public.homework_answers where participant_progress_id=pb), 'Partner A answers leaked to partner B';
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  assert not exists (select 1 from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid),
    'A notification was queued before both partners submitted';
  assert not exists (select 1 from public.in_app_notifications where case_session_id=(ctx->>'case_session')::uuid and notification_type='homework_completed'),
    'A Homework completion inbox notice was created while one partner was incomplete';
  perform set_config('request.jwt.claim.sub', b::text, true);
  assert auth.uid() = b, 'Synthetic partner B JWT claim was not active for the submission RPC';
  assert public.persist_participant_homework(pb, payload, 'submit') = 'submitted', 'Partner B could not submit independently';
  rejected := false;
  begin
    perform public.persist_participant_homework(pb, payload, 'submit');
  exception when others then
    get stacked diagnostics err = message_text;
    if err = 'Submitted answers are read-only' then rejected := true; else raise; end if;
  end;
  assert rejected, 'Duplicate submission was not rejected';
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  assert (select count(*)=1 from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1 and status='pending'),
    'Exactly one initial completion cycle was not queued';
  assert (select cardinality(recipient_profile_ids)=2 and provider_idempotency_key='homework-completion-cycle/' || id::text
    from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1),
    'Recipient snapshot or stable provider idempotency key is invalid';
  select id into cycle_one_id from public.homework_completion_notifications
    where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1;
  assert (select count(*)=2 from public.in_app_notifications notice
    join public.homework_completion_notifications cycle on cycle.id=notice.homework_completion_notification_id
    where notice.notification_type='homework_completed' and notice.homework_completion_notification_id=cycle_one_id
      and notice.recipient_profile_id = any(cycle.recipient_profile_ids)
      and notice.title='Homework Completed'
      and notice.message='Rollback Verifier 2 & Rollback Verifier 3 have completed their Homework for Paired response rollback session.'
      and notice.case_session_id=(ctx->>'case_session')::uuid),
    'Completion did not create one correctly addressed inbox notice per assigned Counselor member';
  assert not exists (select 1 from public.in_app_notifications
    where homework_completion_notification_id=cycle_one_id
      and recipient_profile_id in ((ctx->>'admin')::uuid,(ctx->>'unassigned_counselor')::uuid)),
    'An unassigned Admin or Counselor received a completion notice';
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert not exists (select 1 from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid),
    'Couple participant can read private notification records';
  begin
    perform * from public.claim_due_homework_completion_recipient_deliveries(1);
    raise exception 'Expected authenticated worker-claim denial';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reconcile_homework_completion_notification_attempt(
      gen_random_uuid(), 'accepted', 'synthetic-message', 'synthetic-provider-event', null
    );
    raise exception 'Expected authenticated provider reconciliation denial';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.authorize_homework_completion_notification_delivery(gen_random_uuid(), gen_random_uuid());
    raise exception 'Expected authenticated provider-start denial';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finish_homework_completion_notification_attempt(
      gen_random_uuid(), gen_random_uuid(), 'accepted', 'synthetic-message', null
    );
    raise exception 'Expected authenticated provider-finalization denial';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.homework_completion_notification_payloads limit 1;
    raise exception 'authenticated unexpectedly read private payload storage directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.homework_completion_notification_attempts limit 1;
    raise exception 'authenticated unexpectedly read private attempt storage directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.homework_completion_notification_provider_evidence limit 1;
    raise exception 'authenticated unexpectedly read private evidence storage directly';
  exception when insufficient_privilege then null;
  end;
  assert not has_function_privilege('authenticated',
    'public.request_homework_completion_notification_recovery(uuid)', 'execute'),
    'Legacy cycle-wide recovery RPC is still executable';
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  select count(*) into notification_count from public.homework_completion_notifications
  where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1;
  assert notification_count=1, 'Admin cannot read the durable notification record';
  perform set_config('request.jwt.claim.sub', ctx->>'counselor', true);
  review := public.get_counselor_submitted_homework_review(pa);
  assert review is not null and review->>'sessionTitle' = 'Paired response rollback session', 'Counselor-of-record could not review submitted Homework';
  assert review #>> '{questions,0,title}' = 'Left' and review #>> '{questions,1,title}' = 'Right', 'Published paired headings were not preserved for review';
  assert position('line one' in review #>> '{questions,0,answerText}') > 0 and position('line two' in review #>> '{questions,0,answerText}') > 0, 'Multiline submitted answer was not available to the Counselor';
  perform set_config('request.jwt.claim.sub', ctx->>'unassigned_counselor', true);
  assert public.get_counselor_submitted_homework_review(pa) is null, 'Unassigned Counselor could review Couple Homework';
  begin
    perform public.reopen_participant_homework((ctx->>'case')::uuid, pa);
    raise exception 'Expected unassigned Counselor reopen denial';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'Homework is unavailable' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert public.get_counselor_submitted_homework_review(pa) is null, 'Couple user could invoke Counselor review';
  begin
    perform public.reopen_participant_homework((ctx->>'case')::uuid, pa);
    raise exception 'Expected Couple role reopen denial';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'Homework is unavailable' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', ctx->>'counselor', true);
  assert public.reopen_participant_homework((ctx->>'case')::uuid, pa) is not null, 'Counselor-of-record could not reopen submitted Homework';
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  assert (select status='cancelled' and status_code='homework_reopened' from public.homework_completion_notifications
    where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1),
    format('Reopening did not cancel the unsent completion cycle (status=%s, code=%s)',
      (select status from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1),
      (select status_code from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=1));
  assert (select status='in_progress' and submitted_at is null from public.homework_participant_progress where id=pa), 'Reopen did not reset submission state';
  perform set_config('request.jwt.claim.sub', ctx->>'counselor', true);
  assert public.get_counselor_submitted_homework_review(pb) is not null,
    'Reopening one partner incorrectly hid the other partner submitted response from assigned Counselor';
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert (select answer_text::jsonb ? 'rows' and answer_text like '%line one%' from public.homework_answers where participant_progress_id=pa and homework_version_block_id=left_block), 'Reopen discarded existing paired responses';
  resubmission := jsonb_set(payload, array[left_block::text], to_jsonb(jsonb_build_object('version',1,'rows',jsonb_build_array(
    jsonb_build_object('id',ctx->>'id1','value','Revised after reopen'), jsonb_build_object('id',ctx->>'id2','value','left two')) )::text));
  assert public.persist_participant_homework(pa, resubmission, 'submit') = 'submitted', 'Participant could not edit and resubmit reopened paired responses';
  perform set_config('request.jwt.claim.sub', ctx->>'admin', true);
  assert (select count(*)=2 from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid),
    'Resubmission did not preserve the original cycle and create a new cycle';
  assert (select status='pending' from public.homework_completion_notifications where case_session_id=(ctx->>'case_session')::uuid and completion_cycle=2),
    'Resubmission did not queue the next completion cycle';
  assert (select count(*)=2 from public.in_app_notifications notification
    join public.homework_completion_notifications cycle on cycle.id=notification.homework_completion_notification_id
    where cycle.case_session_id=(ctx->>'case_session')::uuid and cycle.completion_cycle=2
      and notification.notification_type='homework_completed'),
    'Resubmission after reopen did not create one fresh notice per current assigned member';
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert (select answer_text::jsonb #>> '{rows,0,id}' = ctx->>'id1' and answer_text::jsonb #>> '{rows,1,id}' = ctx->>'id2' and answer_text::jsonb #>> '{rows,0,value}' = 'Revised after reopen' from public.homework_answers where participant_progress_id=pa and homework_version_block_id=left_block), 'Resubmission did not preserve stable pair IDs and updated text';
  perform set_config('request.jwt.claim.sub', ctx->>'counselor', true);
  review := public.get_counselor_submitted_homework_review(pa);
  assert review is not null and review #>> '{questions,0,answerText}' like '%Revised after reopen%', 'Counselor review did not reflect resubmitted response';
  perform set_config('request.jwt.claim.sub', b::text, true);
  begin
    perform public.persist_participant_homework(pa, payload, 'save');
    raise exception 'Expected cross-partner persistence denial';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'Active participant progress is unavailable' then raise; end if;
  end;
end;
$participant_checks$;

reset role;

-- Exercise the new trigger for Coach and Campus Lead Counselor-of-record
-- teams as well as the live two-member Counselor team above. A one-profile
-- recipient snapshot represents one currently eligible member of a valid
-- two-member operational team; profile roles/status are restored before the
-- existing delivery-worker assertions below continue.
do $completion_in_app_role_matrix$
declare
  ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
  counselor_profile uuid := (ctx->>'counselor')::uuid;
  second_profile uuid := (ctx->>'counselor_second')::uuid;
  revision_id uuid;
  coach_cycle_id uuid := gen_random_uuid();
  campus_lead_cycle_id uuid := gen_random_uuid();
  coach_first_notice_id uuid;
  coach_second_notice_id uuid;
  campus_lead_notice_id uuid;
begin
  select revision.id into revision_id
  from public.homework_assignment_revisions revision
  join public.homework_assignments assignment on assignment.id=revision.homework_assignment_id
  where assignment.homework_id=(ctx->>'homework')::uuid
    and assignment.counseling_case_id=(ctx->>'case')::uuid
    and assignment.unassigned_at is null and revision.ended_at is null;

  update public.groups set group_type='coach_team' where id=(ctx->>'counselor_group')::uuid;
  delete from public.profile_roles where profile_id in (counselor_profile,second_profile)
    and role in ('counselor','campus_lead','coach');
  insert into public.profile_roles(profile_id,role)
    values (counselor_profile,'coach'),(second_profile,'coach');
  insert into public.homework_completion_notifications(
    id,case_session_id,counseling_case_id,assignment_revision_id,completion_cycle,
    partner_progress_ids,recipient_assignment_id,recipient_group_id,recipient_profile_ids,
    status,next_attempt_at,provider_idempotency_key
  ) values (
    coach_cycle_id,(ctx->>'case_session')::uuid,(ctx->>'case')::uuid,revision_id,20,
    array[(ctx->>'progress_a')::uuid,(ctx->>'progress_b')::uuid],
    (ctx->>'case_assignment')::uuid,(ctx->>'counselor_group')::uuid,
    array[counselor_profile,second_profile],'pending',clock_timestamp(),'verifier/in-app/coach/'||coach_cycle_id::text
  );
  assert (select count(*)=2 from public.in_app_notifications notice
    where notice.homework_completion_notification_id=coach_cycle_id
      and notice.notification_type='homework_completed'
      and notice.recipient_profile_id in (counselor_profile,second_profile)),
    'Coach Counselor-of-record team did not create one in-app notice per eligible member';
  assert (select count(*)=2 from public.homework_completion_notification_deliveries delivery
    where delivery.notification_id=coach_cycle_id
      and delivery.recipient_profile_id in (counselor_profile,second_profile)),
    'Coach Counselor-of-record team email delivery rows changed';

  update public.groups set group_type='campus_lead_team' where id=(ctx->>'counselor_group')::uuid;
  delete from public.profile_roles where profile_id in (counselor_profile,second_profile)
    and role in ('counselor','campus_lead','coach');
  insert into public.profile_roles(profile_id,role) values (counselor_profile,'campus_lead');
  insert into public.homework_completion_notifications(
    id,case_session_id,counseling_case_id,assignment_revision_id,completion_cycle,
    partner_progress_ids,recipient_assignment_id,recipient_group_id,recipient_profile_ids,
    status,next_attempt_at,provider_idempotency_key
  ) values (
    campus_lead_cycle_id,(ctx->>'case_session')::uuid,(ctx->>'case')::uuid,revision_id,21,
    array[(ctx->>'progress_a')::uuid,(ctx->>'progress_b')::uuid],
    (ctx->>'case_assignment')::uuid,(ctx->>'counselor_group')::uuid,
    array[counselor_profile],'pending',clock_timestamp(),'verifier/in-app/campus-lead/'||campus_lead_cycle_id::text
  );
  assert (select count(*)=1 from public.in_app_notifications notice
    where notice.homework_completion_notification_id=campus_lead_cycle_id
      and notice.notification_type='homework_completed'
      and notice.recipient_profile_id=counselor_profile),
    'Single eligible Campus Lead Counselor-of-record member did not receive exactly one notice';
  assert (select count(*)=1 from public.homework_completion_notification_deliveries delivery
    where delivery.notification_id=campus_lead_cycle_id and delivery.recipient_profile_id=counselor_profile),
    'Single eligible Campus Lead email delivery row changed';
  assert not exists (select 1 from public.in_app_notifications notice
    where notice.homework_completion_notification_id in (coach_cycle_id,campus_lead_cycle_id)
      and notice.recipient_profile_id in ((ctx->>'admin')::uuid,
        (ctx->>'unassigned_counselor')::uuid,(ctx->>'unassigned_counselor_second')::uuid)),
    'An Admin or supervising-only Coach received an assigned-team notice';

  select id into coach_first_notice_id from public.in_app_notifications
    where homework_completion_notification_id=coach_cycle_id and recipient_profile_id=counselor_profile;
  select id into coach_second_notice_id from public.in_app_notifications
    where homework_completion_notification_id=coach_cycle_id and recipient_profile_id=second_profile;
  select id into campus_lead_notice_id from public.in_app_notifications
    where homework_completion_notification_id=campus_lead_cycle_id and recipient_profile_id=counselor_profile;

  perform set_config('paired_response_test.ctx',
    (ctx||jsonb_build_object('coach_matrix_cycle',coach_cycle_id,
      'campus_lead_matrix_cycle',campus_lead_cycle_id,
      'coach_first_notice',coach_first_notice_id,'coach_second_notice',coach_second_notice_id,
      'campus_lead_notice',campus_lead_notice_id))::text,true);
end;
$completion_in_app_role_matrix$;

set local role authenticated;
do $completion_in_app_recipient_isolation$
declare ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
begin
  perform set_config('request.jwt.claim.sub',ctx->>'counselor',true);
  assert exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id=(ctx->>'campus_lead_notice')::uuid
      and notification.destination_href='/workspace/cases/'||(ctx->>'case')||'?tab=homework'),
    'Assigned recipient could not read its authorized Case Homework destination';
  perform set_config('request.jwt.claim.sub',ctx->>'counselor_second',true);
  assert exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id=(ctx->>'coach_second_notice')::uuid),
    'Second eligible Coach did not read its own notification';
  assert not exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id=(ctx->>'campus_lead_notice')::uuid),
    'A non-recipient read a Campus Lead notice it does not own';
  perform set_config('request.jwt.claim.sub',ctx->>'unassigned_counselor',true);
  assert not exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id in ((ctx->>'coach_first_notice')::uuid,(ctx->>'coach_second_notice')::uuid,
      (ctx->>'campus_lead_notice')::uuid)),
    'A supervising-only Coach read an unrelated assigned-team notification';
  perform set_config('request.jwt.claim.sub',ctx->>'unassigned_counselor_second',true);
  assert not exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id in ((ctx->>'coach_first_notice')::uuid,(ctx->>'coach_second_notice')::uuid,
      (ctx->>'campus_lead_notice')::uuid)),
    'Second supervising-only Coach read an unrelated assigned-team notification';
  perform set_config('request.jwt.claim.sub',ctx->>'admin',true);
  assert not exists (select 1 from public.list_in_app_notification_page(null,null,null,50) notification
    where notification.id in ((ctx->>'coach_first_notice')::uuid,(ctx->>'coach_second_notice')::uuid,
      (ctx->>'campus_lead_notice')::uuid)),
    'An unassigned Admin read an assigned-team notification';
end;
$completion_in_app_recipient_isolation$;
reset role;

do $restore_completion_in_app_matrix$
declare ctx jsonb := current_setting('paired_response_test.ctx')::jsonb;
begin
  update public.homework_completion_notifications
    set status='cancelled',status_code='runtime_role_matrix_complete',next_attempt_at=null
  where id in ((ctx->>'coach_matrix_cycle')::uuid,(ctx->>'campus_lead_matrix_cycle')::uuid);
  update public.groups set group_type='counselor_team' where id=(ctx->>'counselor_group')::uuid;
  update public.profiles set status='active' where id=(ctx->>'counselor_second')::uuid;
  delete from public.profile_roles where profile_id in ((ctx->>'counselor')::uuid,(ctx->>'counselor_second')::uuid)
    and role in ('counselor','campus_lead','coach');
  insert into public.profile_roles(profile_id,role)
    values ((ctx->>'counselor')::uuid,'counselor'),((ctx->>'counselor_second')::uuid,'counselor');
end;
$restore_completion_in_app_matrix$;

-- The provider worker now claims one recipient delivery at a time. Its
-- current claim, retry, recovery, and webhook behavior is tested by the
-- recipient-level runtime contract rather than this paired-submit contract.
rollback;
