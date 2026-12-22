-- Dashboard refresh signals contain no Intake data. Existing private topic
-- policies authorize organization Admins and only Campus Leads overseeing the
-- named campus; application subscribers reload through authorized loaders.
create or replace function private.notify_dashboard_intake_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and row(old.status, old.campus_id) is not distinct from row(new.status, new.campus_id) then
    return new;
  end if;

  perform private.send_people_realtime_signal('people:admin', 'dashboard_invalidated');

  if tg_op = 'UPDATE' and old.campus_id is not null then
    perform private.send_people_realtime_signal(
      'people:campus:' || old.campus_id::text,
      'dashboard_invalidated'
    );
  end if;

  if new.campus_id is not null
    and (tg_op = 'INSERT' or new.campus_id is distinct from old.campus_id) then
    perform private.send_people_realtime_signal(
      'people:campus:' || new.campus_id::text,
      'dashboard_invalidated'
    );
  end if;

  return new;
end;
$$;

revoke all on function private.notify_dashboard_intake_change() from public, anon, authenticated;

drop trigger if exists notify_dashboard_intake_change on public.intake_requests;
create trigger notify_dashboard_intake_change
after insert or update of status, campus_id on public.intake_requests
for each row execute function private.notify_dashboard_intake_change();
