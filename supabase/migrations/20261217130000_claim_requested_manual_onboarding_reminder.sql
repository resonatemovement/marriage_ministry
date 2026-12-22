create function public.claim_manual_onboarding_reminder(target_delivery_id uuid, allowed_recipients text[])
returns table(delivery_id uuid, claim_token uuid, recipient_email text)
language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  return query update public.manual_onboarding_reminder_deliveries d
    set state='processing',claim_token=gen_random_uuid(),claimed_at=clock_timestamp()
    from public.profiles p
    where d.id=target_delivery_id and d.state='queued'
      and p.id=d.profile_id and p.status='onboarding' and p.onboarding_completed_at is null
      and lower(p.email)=d.recipient_email and d.recipient_email=any(allowed_recipients)
    returning d.id,d.claim_token,d.recipient_email;
end; $$;
revoke all on function public.claim_manual_onboarding_reminder(uuid,text[]) from public,anon,authenticated;
grant execute on function public.claim_manual_onboarding_reminder(uuid,text[]) to service_role;
