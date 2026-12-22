-- Rollback-only authorization contract. Execute after the forward View As guard
-- migration is approved and installed. No provider call is made by this RPC.
begin;

create temporary table intake_resend_view_as_fixture on commit drop as
with campus_lead as (
  select profile.id as profile_id, assignment.campus_id
  from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='campus_lead'
  join public.campus_lead_assignments assignment on assignment.profile_id=profile.id and assignment.ended_at is null
  join public.campuses campus on campus.id=assignment.campus_id and campus.active
  join public.groups lead_team on lead_team.campus_id=assignment.campus_id
    and lead_team.group_type='campus_lead_team'::public.group_type and lead_team.active
  join public.group_members membership on membership.group_id=lead_team.id
    and membership.profile_id=profile.id and membership.ended_at is null
  where profile.status='active'
    and not exists(select 1 from public.profile_roles privileged where privileged.profile_id=profile.id and privileged.role in ('admin','super_admin'))
  order by profile.id, assignment.campus_id limit 1
), super_admin as (
  select profile.id as profile_id
  from public.profiles profile join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='super_admin'
  where profile.status='active'
    and not exists(select 1 from private.super_admin_view_sessions session_row where session_row.actor_profile_id=profile.id and session_row.status='active')
  order by profile.id limit 1
), admin as (
  select profile.id as profile_id from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='admin'
  where profile.status='active' order by profile.id limit 1
), coach as (
  select profile.id as profile_id from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='coach'
  where profile.status='active'
    and not exists(select 1 from public.profile_roles privileged where privileged.profile_id=profile.id and privileged.role in ('admin','super_admin','campus_lead'))
  order by profile.id limit 1
), couple_subject as (
  select profile.id as profile_id from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id=profile.id and role_row.role='couple'
  where profile.status='active'
    and not exists(select 1 from public.profile_roles privileged where privileged.profile_id=profile.id and privileged.role in ('admin','super_admin'))
  order by profile.id limit 1
), same_campus_request as (
  select request.id as request_id
  from public.intake_requests request cross join campus_lead lead
  where request.campus_id=lead.campus_id
    and exists(select 1 from public.intake_request_people person where person.intake_request_id=request.id and person.person_position='requester')
    and not exists(
      select 1 from public.notification_deliveries delivery
      join public.intake_request_people person on person.intake_request_id=request.id and person.person_position='requester'
      where delivery.event_type='intake.submitted' and delivery.related_entity_type='intake_request'
        and delivery.related_entity_id=request.id and delivery.template_key='intake_submitted_couple_email'
        and delivery.recipient_profile_id is null and lower(delivery.recipient_email)=lower(person.email)
        and (delivery.status='pending' or delivery.created_at>now()-interval '30 seconds')
    )
    and not exists(
      select 1 from public.notification_deliveries delivery
      where delivery.event_type='intake.submitted' and delivery.related_entity_type='intake_request'
        and delivery.related_entity_id=request.id and delivery.template_key='intake_submitted_admin_email'
        and delivery.recipient_profile_id=lead.profile_id
        and (delivery.status='pending' or delivery.created_at>now()-interval '30 seconds')
    )
  order by request.created_at desc limit 1
), cross_campus_request as (
  select request.id as request_id
  from public.intake_requests request cross join campus_lead lead
  where request.campus_id is not null and request.campus_id<>lead.campus_id
    and not exists(select 1 from public.campus_lead_assignments assignment where assignment.profile_id=lead.profile_id and assignment.campus_id=request.campus_id and assignment.ended_at is null)
  order by request.created_at desc limit 1
)
select lead.profile_id as campus_lead_id, lead.campus_id,
  super_admin.profile_id as super_admin_id, admin.profile_id as admin_id,
  coach.profile_id as coach_id, couple_subject.profile_id as couple_subject_id,
  same_campus_request.request_id, cross_campus_request.request_id as cross_campus_request_id,
  (select count(*) from public.notification_deliveries delivery
    where delivery.event_type='intake.submitted'
      and delivery.related_entity_type='intake_request'
      and delivery.related_entity_id=same_campus_request.request_id) as request_deliveries_before
from campus_lead lead cross join super_admin cross join admin cross join coach cross join couple_subject cross join same_campus_request cross join cross_campus_request;

do $fixture_assertions$
declare fixture intake_resend_view_as_fixture%rowtype;
begin
  select * into fixture from intake_resend_view_as_fixture;
  if fixture.campus_lead_id is null or fixture.super_admin_id is null or fixture.admin_id is null
    or fixture.coach_id is null or fixture.couple_subject_id is null or fixture.request_id is null
    or fixture.cross_campus_request_id is null then
    raise exception 'Required active role, same-campus Intake, and cross-campus Intake fixtures are unavailable';
  end if;
end
$fixture_assertions$;

grant select on intake_resend_view_as_fixture to authenticated,anon;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $authorized_claims$
declare fixture intake_resend_view_as_fixture%rowtype; result jsonb; message_text text;
begin
  select * into fixture from intake_resend_view_as_fixture;

  perform set_config('request.jwt.claim.sub',fixture.admin_id::text,true);
  result:=public.claim_intake_notification_resend(fixture.request_id,'requester',null);
  if result->>'created'<>'true' then raise exception 'Admin receipt resend claim failed: %',result; end if;
  result:=public.claim_intake_notification_resend(fixture.request_id,'requester',null);
  if result->>'created'<>'false' or result->>'reason'<>'pending' then
    raise exception 'Admin duplicate/cooldown claim was not suppressed: %',result;
  end if;

  perform set_config('request.jwt.claim.sub',fixture.campus_lead_id::text,true);
  result:=public.claim_intake_notification_resend(fixture.request_id,'staff',fixture.campus_lead_id);
  if result->>'created'<>'true' then raise exception 'Campus Lead staff notification claim failed: %',result; end if;

  message_text:=null;
  begin
    perform public.claim_intake_notification_resend(fixture.request_id,'staff','00000000-0000-0000-0000-000000000000'::uuid);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%no longer eligible%' then
    raise exception 'Invalid staff recipient was not rejected: %',message_text;
  end if;

  message_text:=null;
  begin
    perform public.claim_intake_notification_resend(fixture.cross_campus_request_id,'requester',null);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null then raise exception 'Cross-campus Campus Lead claim was allowed'; end if;

  perform set_config('request.jwt.claim.sub',fixture.coach_id::text,true);
  message_text:=null;
  begin
    perform public.claim_intake_notification_resend(fixture.request_id,'requester',null);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null then raise exception 'Coach claim was allowed'; end if;

end
$authorized_claims$;
reset role;

-- Normal Super Admin resend remains allowed when no View As session exists.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $super_admin_normal_claim$
declare fixture intake_resend_view_as_fixture%rowtype; result jsonb;
begin
  select * into fixture from intake_resend_view_as_fixture;
  perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
  result:=public.claim_intake_notification_resend(fixture.request_id,'staff',fixture.admin_id);
  if result->>'created'<>'true' then raise exception 'Super Admin staff notification claim failed: %',result; end if;
end
$super_admin_normal_claim$;
reset role;

-- Create the View As session in the elevated transaction context, then use only
-- authenticated calls for the public claim RPC denial checks.
do $view_as_session_fixture$
declare fixture intake_resend_view_as_fixture%rowtype;
begin
  select * into fixture from intake_resend_view_as_fixture;
  insert into private.super_admin_view_sessions(
    actor_profile_id,subject_profile_id,workspace,status,created_at,last_activity_at,expires_at,absolute_expires_at
  ) values (
    fixture.super_admin_id,fixture.couple_subject_id,'couple','active',now(),now(),now()+interval '20 minutes',now()+interval '60 minutes'
  );
end
$view_as_session_fixture$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $view_as_denials$
declare fixture intake_resend_view_as_fixture%rowtype; message_text text;
begin
  select * into fixture from intake_resend_view_as_fixture;
  perform set_config('request.jwt.claim.sub',fixture.super_admin_id::text,true);
  message_text:=null;
  begin
    perform public.claim_intake_notification_resend(fixture.request_id,'partner',null);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Application changes are disabled while viewing as another user%' then
    raise exception 'Super Admin View As receipt claim was not blocked by the established guard: %',message_text;
  end if;

  message_text:=null;
  begin
    perform public.claim_intake_notification_resend(fixture.request_id,'staff',fixture.admin_id);
  exception when others then message_text:=sqlerrm;
  end;
  if message_text is null or message_text not like '%Application changes are disabled while viewing as another user%' then
    raise exception 'Super Admin View As staff claim was not blocked by the established guard: %',message_text;
  end if;

end
$view_as_denials$;
reset role;

do $delivery_claim_count$
declare fixture intake_resend_view_as_fixture%rowtype; actual_count integer;
begin
  select * into fixture from intake_resend_view_as_fixture;
  select count(*) into actual_count from public.notification_deliveries delivery
  where delivery.event_type='intake.submitted'
    and delivery.related_entity_type='intake_request'
    and delivery.related_entity_id=fixture.request_id;
  if actual_count<>fixture.request_deliveries_before+3 then
    raise exception 'Expected exactly three authorized claims and no View As or denied claims; count %, baseline %',
      actual_count, fixture.request_deliveries_before;
  end if;
end
$delivery_claim_count$;

set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
do $anonymous_denial$
declare fixture intake_resend_view_as_fixture%rowtype; denied boolean:=false;
begin
  select * into fixture from intake_resend_view_as_fixture;
  begin
    perform public.claim_intake_notification_resend(fixture.request_id,'requester',null);
  exception when insufficient_privilege then denied:=true;
  end;
  if not denied then raise exception 'Anonymous Intake notification resend claim was allowed'; end if;
end
$anonymous_denial$;
reset role;

-- The transaction-created session and three authorized notification-delivery claims below
-- are all rolled back. After rollback, externally verify notification_deliveries
-- returned to the pre-run row count and the View As session did not persist.
rollback;
