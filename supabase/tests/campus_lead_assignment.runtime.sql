-- DEV verifier. Expand the approved migration at the marker before execution.
begin;
-- APPROVED_MIGRATION_SQL
create temporary table campus_assignment_results(test text primary key, result text not null, detail text) on commit drop;
grant select, insert on campus_assignment_results to authenticated;
create function pg_temp.assignment_state(target_case uuid, new_assignment uuid, old_team uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'new_active', (select count(*) from public.case_assignments where id=new_assignment and counseling_case_id=target_case and ended_at is null),
    'old_ended', (select count(*) from public.case_assignments where counseling_case_id=target_case and assigned_group_id=old_team and ended_at is not null),
    'active_care', (select count(*) from public.case_assignments where counseling_case_id=target_case and assignment_type in ('counselor','campus_lead') and ended_at is null)
  );
$$;
grant execute on function pg_temp.assignment_state(uuid,uuid,uuid) to authenticated;
set local role authenticated;
do $verify$
declare
  lead_a uuid := '0317d343-cd99-473e-ad94-02fc79107da5';
  lead_b uuid := 'f8029bf4-178f-4b7d-9e2b-9d9823ae4754';
  admin_id uuid := '10af93d1-20c0-4fd7-948e-22ef36d39da7';
  pre_couple uuid := '82d107f4-8bb9-458a-a1a7-75afe11561cc';
  lead_team_a uuid := '46a3bd43-b970-4703-8a93-4d83d0ca164b';
  existing_case uuid := '48e9f797-f149-4bd7-afb5-7cad847bb28d';
  coach_team uuid := '5367e55e-0753-457c-b1b5-054debc5f8c8';
  old_coach_team uuid := '72bb363b-6c4a-4a29-8a29-3c2c0319b1ec';
  counselor_team uuid := '74dd5b29-149f-4cd4-91e9-5c2c8e337b3d';
  ineligible_team uuid := '629ce9aa-e704-490f-ad76-338e94884a00';
  created_case uuid;
  assignment_id uuid;
  error_text text;
  active_count integer;
  state jsonb;
begin
  if exists(select 1 from public.counseling_cases where couple_group_id = pre_couple) then
    raise exception 'Pre-Case fixture already has a Case';
  end if;
  perform set_config('request.jwt.claim.sub', lead_a::text, true);
  assignment_id := public.ensure_and_assign_counseling_case(pre_couple, lead_team_a, null, 'counselor', 'Campus Lead rollback verifier');
  select id into created_case from public.counseling_cases where couple_group_id = pre_couple;
  if assignment_id is null or created_case is null or not exists(
    select 1 from public.case_assignments where id = assignment_id and counseling_case_id = created_case
      and assigned_group_id = lead_team_a and assignment_type = 'counselor' and ended_at is null
  ) then raise exception 'Pre-Case self assignment did not create the expected counselor-of-record'; end if;
  insert into pg_temp.campus_assignment_results values ('pre_case_self','PASS','Case and counselor-of-record created transactionally');

  error_text := null;
  begin
    perform public.assign_counseling_case_as_campus_lead(created_case, lead_team_a, 'counselor');
  exception when others then error_text := sqlerrm; end;
  if error_text <> 'Couple is already assigned to this team' then raise exception 'Duplicate target was not rejected: %', coalesce(error_text,'none'); end if;
  insert into pg_temp.campus_assignment_results values ('duplicate_target','PASS',error_text);

  error_text := null;
  begin
    perform public.assign_counseling_case_as_campus_lead(created_case, coach_team, 'counselor');
  exception when others then error_text := sqlerrm; end;
  if error_text <> 'Choose an active eligible same-campus counseling team' then raise exception 'Cross-campus team was not rejected: %', coalesce(error_text,'none'); end if;
  insert into pg_temp.campus_assignment_results values ('cross_campus_target','PASS',error_text);

  perform set_config('request.jwt.claim.sub', lead_b::text, true);
  error_text := null;
  begin
    perform public.assign_counseling_case_as_campus_lead(created_case, lead_team_a, 'counselor');
  exception when others then error_text := sqlerrm; end;
  if error_text <> 'Counseling case is outside the Campus Lead scope' then raise exception 'Cross-campus actor was not rejected: %', coalesce(error_text,'none'); end if;
  insert into pg_temp.campus_assignment_results values ('cross_campus_actor','PASS',error_text);

  error_text := null;
  begin
    perform public.assign_counseling_case_as_campus_lead(existing_case, ineligible_team, 'counselor');
  exception when others then error_text := sqlerrm; end;
  if error_text <> 'Counseling team is not ready for assignment' then raise exception 'Ineligible team was not rejected: %', coalesce(error_text,'none'); end if;
  insert into pg_temp.campus_assignment_results values ('ineligible_team','PASS',error_text);

  assignment_id := public.assign_counseling_case_as_campus_lead(existing_case, coach_team, 'counselor', 'Campus Lead rollback verifier');
  state := pg_temp.assignment_state(existing_case, assignment_id, old_coach_team);
  if assignment_id is null or (state->>'new_active')::integer <> 1 or (state->>'old_ended')::integer < 1 then
    raise exception 'Same-campus Coach reassignment did not preserve history: %', state; end if;
  insert into pg_temp.campus_assignment_results values ('same_campus_coach','PASS','New active assignment; old assignment ended');

  assignment_id := public.assign_counseling_case_as_campus_lead(existing_case, counselor_team, 'counselor', 'Campus Lead rollback verifier');
  state := pg_temp.assignment_state(existing_case, assignment_id, coach_team);
  if assignment_id is null or (state->>'new_active')::integer <> 1 or (state->>'old_ended')::integer < 1 then
    raise exception 'Same-campus Counselor reassignment did not preserve history: %', state; end if;
  insert into pg_temp.campus_assignment_results values ('same_campus_counselor','PASS','New active assignment; Coach assignment ended');

  active_count := (state->>'active_care')::integer;
  if active_count <> 1 then raise exception 'Expected one active counselor-of-record, got %',active_count; end if;
  insert into pg_temp.campus_assignment_results values ('counselor_integrity','PASS','Exactly one active counselor-of-record');

  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  assignment_id := public.ensure_and_assign_counseling_case('ee688620-2959-499f-bde1-9608ba3d7527', old_coach_team, null, 'counselor', 'Admin rollback verifier');
  if assignment_id is null or (pg_temp.assignment_state('48e9f797-f149-4bd7-afb5-7cad847bb28d', assignment_id, counselor_team)->>'new_active')::integer <> 1 then
    raise exception 'Admin assignment path did not preserve existing behavior'; end if;
  insert into pg_temp.campus_assignment_results values ('admin_path','PASS','Admin assigned through unchanged canonical path');
end;
$verify$;
reset role;
select json_agg(row_to_json(r) order by test) as assertions from campus_assignment_results r;
rollback;
