-- Run only after expanding the pending migration into the same transaction.
-- The partner campus change is rolled back with the migration.
do $$
begin
  if (select count(*) from private.couple_affiliated_campuses('ee688620-2959-499f-bde1-9608ba3d7527')) <> 1 then
    raise exception 'Expected one original Couple campus';
  end if;
end;
$$;
update public.profiles set campus_id = '22ca6a32-ea17-4606-9b5f-c6eda70fd509'
where id = '5b9d43f1-41cc-4fae-845f-45a98a8e56d6';
update public.invitations set campus_id = '22ca6a32-ea17-4606-9b5f-c6eda70fd509'
where id = '8f123900-e99d-4fdb-87a7-00c2cbd3c485';
update public.case_assignments set ended_at = now(), end_reason = 'Rollback-only verifier'
where counseling_case_id = '48e9f797-f149-4bd7-afb5-7cad847bb28d'
  and assignment_type = 'counselor' and ended_at is null;
insert into public.campus_lead_assignments(profile_id, campus_id)
values ('b16b0f75-5f9f-4fed-adbd-462fef97b353', '22ca6a32-ea17-4606-9b5f-c6eda70fd509');
set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', 'b16b0f75-5f9f-4fed-adbd-462fef97b353', true);
end; $$;
do $$
declare couple_id uuid := 'ee688620-2959-499f-bde1-9608ba3d7527';
  oakland uuid := '7695d7ab-0dc1-49a6-a8bf-3ca1cba817ca';
  hayward uuid := '22ca6a32-ea17-4606-9b5f-c6eda70fd509';
  visible_count integer;
  assignment_id uuid;
begin
  select count(*) into visible_count from public.get_authorized_couple_campuses(array[couple_id]);
  if visible_count <> 2 then raise exception 'Expected two split Couple campuses, got %', visible_count; end if;
  if (select count(*) from public.get_campus_lead_oversight_projection_v2(oakland) where couple_group_id = couple_id) <> 1 then
    raise exception 'Original campus oversight must include Couple exactly once';
  end if;
  select count(*) into visible_count from public.get_authorized_couple_campuses(array[couple_id]);
  if visible_count <> 2 then raise exception 'Split Couple must display both campuses, got %', visible_count; end if;
  if (select count(*) from public.get_campus_lead_oversight_projection_v2(oakland) where couple_group_id = couple_id) <> 1 then
    raise exception 'Oakland oversight must still include split Couple once';
  end if;
  if (select count(*) from public.get_campus_lead_couple_detail(couple_id)) <> 1 then
    raise exception 'Oakland Lead must read split Couple detail';
  end if;
  if (select count(*) from public.get_campus_lead_assignment_candidates(oakland) where couple_group_id = couple_id) <> 1
    or (select count(*) from public.get_campus_lead_assignment_candidates(hayward) where couple_group_id = couple_id) <> 1 then
    raise exception 'Multi-campus Lead must see Couple once per eligible campus';
  end if;
  assignment_id := public.ensure_and_assign_counseling_case(couple_id,
    '319dca79-c941-4afd-9159-8b893435773b', null, 'campus_lead');
  if assignment_id is null then
    raise exception 'Campus Lead self-assignment failed';
  end if;
  assignment_id := public.ensure_and_assign_counseling_case(couple_id,
    '4f7bd5b9-f6d7-4f2b-bf79-5464ad7943cb', null, 'counselor');
  if assignment_id is null then
    raise exception 'Multi-campus Lead could not assign in second campus';
  end if;
  if (select count(*) from public.get_campus_lead_couple_pending_invitations('9f9dc4a7-36f1-45fd-9e4d-794e215378b1')) <> 2 then
    raise exception 'Oakland Lead must see both pending member cards';
  end if;
  perform set_config('request.jwt.claim.sub', '0317d343-cd99-473e-ad94-02fc79107da5', true);
  if (select count(*) from public.get_authorized_couple_campuses(array[couple_id])) <> 2 then
    raise exception 'Hayward Lead must see both Couple affiliations';
  end if;
  if (select count(*) from public.get_campus_lead_oversight_projection_v2(hayward) where couple_group_id = couple_id) <> 1 then
    raise exception 'Hayward oversight must include split Couple once';
  end if;
  if (select count(*) from public.get_campus_lead_couple_detail(couple_id)) <> 1 then
    raise exception 'Hayward Lead must read split Couple detail';
  end if;
  begin
    perform public.ensure_and_assign_counseling_case(couple_id,
      '319dca79-c941-4afd-9159-8b893435773b', null, 'counselor');
    raise exception 'Hayward-only Lead improperly assigned Oakland team';
  exception when others then
    if sqlerrm = 'Hayward-only Lead improperly assigned Oakland team' then raise; end if;
    if sqlerrm not like '%outside the Campus Lead scope%' then
      raise exception 'Unexpected cross-campus assignment denial: %', sqlerrm;
    end if;
  end;
  if exists (select 1 from public.get_authorized_couple_campuses(array['38fe99ed-e17e-4262-8807-4293ef2e7384'::uuid])) then
    raise exception 'Hayward Lead must not see unrelated Oakland-only Couple';
  end if;
  if (select count(*) from public.get_campus_lead_couple_pending_invitations('9f9dc4a7-36f1-45fd-9e4d-794e215378b1')) <> 2 then
    raise exception 'Hayward Lead must see both pending member cards';
  end if;
  if (select count(*) from public.get_campus_lead_couple_pending_invitations('9f9dc4a7-36f1-45fd-9e4d-794e215378b1') where resend_eligible) <> 1 then
    raise exception 'Hayward Lead may resend only Hayward pending partner';
  end if;
  perform set_config('request.jwt.claim.sub', 'ac61e50e-8ab4-4d28-8d90-e9973e7705c5', true);
  if exists (select 1 from public.get_authorized_couple_campuses(array[couple_id])) then
    raise exception 'Unprivileged actor must not read Couple affiliation projection';
  end if;
  raise notice 'PASS: original, split, multi-campus candidate, self-assignment, second-campus assignment, both Campus Leads, detail, cross-campus denial, pending invitations, resend scope, duplicate scope, unauthorized actor';
end;
$$;
reset role;
do $$
begin
  if (select count(*) from public.case_assignments
    where counseling_case_id = '48e9f797-f149-4bd7-afb5-7cad847bb28d'
      and assigned_group_id = '4f7bd5b9-f6d7-4f2b-bf79-5464ad7943cb'
      and ended_at is null) <> 1
    or (select count(*) from public.case_assignments
      where counseling_case_id = '48e9f797-f149-4bd7-afb5-7cad847bb28d'
        and assigned_group_id = '319dca79-c941-4afd-9159-8b893435773b'
        and ended_at is not null) < 1 then
    raise exception 'Reassignment did not preserve history and select the new target';
  end if;
end;
$$;
select 'multi-campus assertions passed' as verification_result;
