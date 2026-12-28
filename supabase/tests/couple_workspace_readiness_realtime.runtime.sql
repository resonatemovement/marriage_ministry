-- Read-only authenticated verification against existing DEV assessment records.
-- No assessment, case, profile, or Auth fixtures are created.
begin;

do $catalog$
begin
  assert exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assessment_case_schedules'
  ), 'Assessment schedules are not in the Realtime publication';
  assert exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assessment_participant_assignments'
  ), 'Participant assignments are not in the Realtime publication';
  assert exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assessment_attempts'
  ), 'Assessment attempts are not in the Realtime publication';

  assert (select relrowsecurity from pg_catalog.pg_class where oid = 'public.assessment_case_schedules'::regclass), 'Assessment schedule RLS is disabled';
  assert (select relrowsecurity from pg_catalog.pg_class where oid = 'public.assessment_participant_assignments'::regclass), 'Participant assignment RLS is disabled';
  assert (select relrowsecurity from pg_catalog.pg_class where oid = 'public.assessment_attempts'::regclass), 'Assessment attempt RLS is disabled';
  assert has_table_privilege('authenticated', 'public.assessment_case_schedules', 'SELECT'), 'Authenticated schedule reads are no longer granted';
  assert has_table_privilege('authenticated', 'public.assessment_participant_assignments', 'SELECT'), 'Authenticated participant assignment reads are no longer granted';
  assert has_table_privilege('authenticated', 'public.assessment_attempts', 'SELECT'), 'Authenticated attempt reads are no longer granted';
  assert not has_table_privilege('anon', 'public.assessment_case_schedules', 'SELECT'), 'Anonymous schedule reads are granted';
  assert not has_table_privilege('anon', 'public.assessment_participant_assignments', 'SELECT'), 'Anonymous participant assignment reads are granted';
  assert not has_table_privilege('anon', 'public.assessment_attempts', 'SELECT'), 'Anonymous attempt reads are granted';

  assert exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'assessment_case_schedules'
      and policyname = 'assessment_case_schedules_authorized_read' and cmd = 'SELECT'
      and qual = 'private.assessment_can_read_case(counseling_case_id)'
  ), 'Assessment schedule authorization policy changed';
  assert exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'assessment_participant_assignments'
      and policyname like 'assessment_participant_assignments_owner_or_authorized_staff%'
      and cmd = 'SELECT'
      and qual = '((profile_id = auth.uid()) OR private.assessment_can_read_staff_results(counseling_case_id))'
  ), 'Participant assignment owner/case authorization policy changed';
  assert exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'assessment_attempts'
      and policyname = 'assessment_attempts_owner_or_authorized_staff_read'
      and cmd = 'SELECT'
      and qual = '((profile_id = auth.uid()) OR private.assessment_can_read_staff_results(private.assessment_attempt_case_id(id)))'
  ), 'Assessment attempt owner/case authorization policy changed';
end;
$catalog$;

do $context$
declare
  own_profile uuid;
  own_case uuid;
  own_schedule uuid;
  own_assignment uuid;
  own_attempt_id uuid;
  partner_assignment uuid;
  partner_attempt_id uuid;
  unrelated_schedule uuid;
begin
  select own.profile_id, own.counseling_case_id, own.assessment_schedule_id, own.id, own_attempt.id,
    partner.id, partner_attempt.id, unrelated.id
  into own_profile, own_case, own_schedule, own_assignment, own_attempt_id,
    partner_assignment, partner_attempt_id, unrelated_schedule
  from public.assessment_participant_assignments own
  join public.assessment_case_schedules own_schedule_row on own_schedule_row.id = own.assessment_schedule_id
  join public.counseling_cases counseling_case on counseling_case.id = own.counseling_case_id
  join public.group_members couple_member on couple_member.group_id = counseling_case.couple_group_id
    and couple_member.profile_id = own.profile_id and couple_member.ended_at is null
  join public.profile_roles couple_role on couple_role.profile_id = own.profile_id and couple_role.role = 'couple'
  join public.assessment_attempts own_attempt on own_attempt.participant_assignment_id = own.id and own_attempt.profile_id = own.profile_id
  join public.assessment_participant_assignments partner on partner.counseling_case_id = own.counseling_case_id
    and partner.profile_id <> own.profile_id
  join public.assessment_attempts partner_attempt on partner_attempt.participant_assignment_id = partner.id and partner_attempt.profile_id = partner.profile_id
  join public.assessment_case_schedules unrelated on unrelated.counseling_case_id <> own.counseling_case_id
  order by own.assigned_at, own.id
  limit 1;

  assert own_profile is not null, 'No existing Couple assessment records support authenticated isolation verification';
  perform set_config('readiness_realtime_test.ctx', jsonb_build_object(
    'own_profile', own_profile,
    'own_case', own_case,
    'own_schedule', own_schedule,
    'own_assignment', own_assignment,
    'own_attempt', own_attempt_id,
    'partner_assignment', partner_assignment,
    'partner_attempt', partner_attempt_id,
    'unrelated_schedule', unrelated_schedule
  )::text, true);
end;
$context$;

set local role authenticated;

do $authorization$
declare
  ctx jsonb := current_setting('readiness_realtime_test.ctx')::jsonb;
  visible_count integer;
begin
  perform set_config('request.jwt.claim.sub', ctx->>'own_profile', true);

  select count(*) into visible_count from public.assessment_case_schedules where id = (ctx->>'own_schedule')::uuid and counseling_case_id = (ctx->>'own_case')::uuid;
  assert visible_count = 1, 'Couple cannot read its own case assessment schedule';
  select count(*) into visible_count from public.assessment_case_schedules where id = (ctx->>'unrelated_schedule')::uuid;
  assert visible_count = 0, 'Couple can read an unrelated case assessment schedule';
  select count(*) into visible_count from public.assessment_participant_assignments where id = (ctx->>'own_assignment')::uuid and profile_id = auth.uid();
  assert visible_count = 1, 'Couple cannot read its own participant assignment';
  select count(*) into visible_count from public.assessment_participant_assignments where id = (ctx->>'partner_assignment')::uuid and profile_id <> auth.uid();
  assert visible_count = 0, 'Couple can read its partner participant assignment';
  select count(*) into visible_count from public.assessment_attempts where id = (ctx->>'own_attempt')::uuid and profile_id = auth.uid();
  assert visible_count = 1, 'Couple cannot read its own assessment attempt';
  select count(*) into visible_count from public.assessment_attempts where id = (ctx->>'partner_attempt')::uuid and profile_id <> auth.uid();
  assert visible_count = 0, 'Couple can read its partner assessment attempt';
end;
$authorization$;

rollback;
