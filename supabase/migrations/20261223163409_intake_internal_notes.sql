begin;

create table public.intake_notes (
  id uuid primary key default gen_random_uuid(),
  intake_request_id uuid not null references public.intake_requests(id) on delete cascade,
  campus_id uuid not null,
  submission_id uuid not null unique,
  author_profile_id uuid not null,
  author_name text not null check (length(btrim(author_name)) between 1 and 160),
  author_role public.app_role not null check (author_role in ('super_admin', 'admin', 'campus_lead')),
  author_photo_path text,
  body text not null check (length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by_profile_id uuid
);

create index intake_notes_visible_page_idx
  on public.intake_notes (intake_request_id, created_at desc, id desc)
  where deleted_at is null;

create table public.intake_note_revisions (
  id bigint generated always as identity primary key,
  note_id uuid not null references public.intake_notes(id) on delete cascade,
  intake_request_id uuid not null references public.intake_requests(id) on delete cascade,
  action text not null check (action in ('created', 'edited', 'deleted')),
  note_author_profile_id uuid not null,
  note_author_name text not null,
  note_author_role public.app_role not null,
  actor_profile_id uuid not null,
  actor_name text not null,
  actor_role public.app_role not null check (actor_role in ('super_admin', 'admin', 'campus_lead')),
  body text not null,
  created_at timestamptz not null default clock_timestamp()
);

create index intake_note_revisions_note_history_idx
  on public.intake_note_revisions (note_id, created_at, id);

alter table public.intake_notes enable row level security;
alter table public.intake_note_revisions enable row level security;
revoke all on public.intake_notes, public.intake_note_revisions from public, anon, authenticated, service_role;
revoke all on sequence public.intake_note_revisions_id_seq from public, anon, authenticated, service_role;

create or replace function private.current_user_can_access_intake_notes(target_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.current_user_is_active()), false)
    and coalesce((select private.current_user_has_role(array['super_admin', 'admin', 'campus_lead']::public.app_role[])), false)
    and coalesce((select private.current_user_can_manage_intake(target_request_id)), false);
$$;

create or replace function private.current_user_intake_note_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select private.current_user_has_role(array['super_admin']::public.app_role[])) then 'super_admin'::public.app_role
    when (select private.current_user_has_role(array['admin']::public.app_role[])) then 'admin'::public.app_role
    when (select private.current_user_has_role(array['campus_lead']::public.app_role[])) then 'campus_lead'::public.app_role
    else null
  end;
$$;

revoke all on function private.current_user_can_access_intake_notes(uuid) from public, anon, authenticated, service_role;
revoke all on function private.current_user_intake_note_role() from public, anon, authenticated, service_role;

create or replace function public.get_intake_notes(
  target_request_id uuid,
  target_before_created_at timestamptz default null,
  target_before_note_id uuid default null,
  target_page_size integer default 10
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.app_role := (select private.current_user_intake_note_role());
  v_page_size integer := greatest(1, least(coalesce(target_page_size, 10), 10));
begin
  if v_actor is null or not (select private.current_user_can_access_intake_notes(target_request_id)) then
    raise exception 'Not authorized to view Intake notes';
  end if;
  if (target_before_created_at is null) <> (target_before_note_id is null) then
    raise exception 'Invalid Intake note page cursor';
  end if;

  return (
    with candidates as (
      select note.id, note.intake_request_id, note.body, note.author_profile_id,
        note.author_name, note.author_role, note.author_photo_path,
        note.created_at, note.updated_at, note.edited_at, note.deleted_at
      from public.intake_notes note
      where note.intake_request_id = target_request_id
        and note.deleted_at is null
        and (target_before_created_at is null or (note.created_at, note.id) < (target_before_created_at, target_before_note_id))
      order by note.created_at desc, note.id desc
      limit v_page_size + 1
    ), visible_page as (
      select * from candidates order by created_at desc, id desc limit v_page_size
    )
    select pg_catalog.jsonb_build_object(
      'notes', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', page.id,
          'body', page.body,
          'author_profile_id', page.author_profile_id,
          'author_name', page.author_name,
          'author_role', page.author_role,
          'author_photo_path', page.author_photo_path,
          'created_at', page.created_at,
          'updated_at', page.updated_at,
          'edited_at', page.edited_at,
          'can_edit', page.author_profile_id = v_actor,
          'can_delete', page.author_profile_id = v_actor or v_actor_role in ('super_admin', 'admin')
        ) order by page.created_at desc, page.id desc)
        from visible_page page
      ), '[]'::jsonb),
      'has_more', (select count(*) > v_page_size from candidates),
      'note_count', (select count(*) from public.intake_notes note where note.intake_request_id = target_request_id and note.deleted_at is null)
    )
  );
end;
$$;

create or replace function public.create_intake_note(
  target_request_id uuid,
  target_body text,
  target_submission_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.app_role := (select private.current_user_intake_note_role());
  v_actor_name text;
  v_actor_photo_path text;
  v_campus_id uuid;
  v_body text := nullif(pg_catalog.btrim(coalesce(target_body, '')), '');
  v_note public.intake_notes%rowtype;
begin
  if v_actor is null or not (select private.current_user_can_access_intake_notes(target_request_id)) then
    raise exception 'Not authorized to add an Intake note';
  end if;
  perform public.assert_view_as_writes_allowed();
  if target_submission_id is null or v_body is null or pg_catalog.char_length(v_body) > 10000 then
    raise exception 'Enter an Intake note between 1 and 10000 characters';
  end if;

  select pg_catalog.concat_ws(' ', nullif(pg_catalog.btrim(profile.first_name), ''), nullif(pg_catalog.btrim(profile.last_name), '')),
    profile.photo_path
  into v_actor_name, v_actor_photo_path
  from public.profiles profile where profile.id = v_actor and profile.status = 'active';
  if not found or nullif(pg_catalog.btrim(v_actor_name), '') is null or v_actor_role is null then
    raise exception 'The active note author profile is unavailable';
  end if;
  select request.campus_id into v_campus_id
  from public.intake_requests request where request.id = target_request_id for update;
  if not found then raise exception 'Intake Request not found'; end if;

  insert into public.intake_notes (
    intake_request_id, campus_id, submission_id, author_profile_id, author_name, author_role, author_photo_path, body
  ) values (
    target_request_id, v_campus_id, target_submission_id, v_actor, v_actor_name, v_actor_role, v_actor_photo_path, v_body
  ) on conflict (submission_id) do nothing returning * into v_note;

  if not found then
    select note.* into v_note from public.intake_notes note where note.submission_id = target_submission_id;
    if not found or v_note.intake_request_id <> target_request_id or v_note.author_profile_id <> v_actor then
      raise exception 'This Intake note submission identifier is already in use';
    end if;
    return pg_catalog.jsonb_build_object('created', false, 'note_id', v_note.id);
  end if;

  insert into public.intake_note_revisions (
    note_id, intake_request_id, action, note_author_profile_id, note_author_name, note_author_role,
    actor_profile_id, actor_name, actor_role, body
  ) values (
    v_note.id, target_request_id, 'created', v_actor, v_actor_name, v_actor_role,
    v_actor, v_actor_name, v_actor_role, v_body
  );
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (v_actor, 'intake_note.created', 'intake_note', v_note.id, pg_catalog.jsonb_build_object('intake_request_id', target_request_id));
  return pg_catalog.jsonb_build_object('created', true, 'note_id', v_note.id);
end;
$$;

create or replace function public.update_intake_note(
  target_note_id uuid,
  target_body text,
  target_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.app_role := (select private.current_user_intake_note_role());
  v_actor_name text;
  v_note public.intake_notes%rowtype;
  v_body text := nullif(pg_catalog.btrim(coalesce(target_body, '')), '');
  v_changed_at timestamptz := pg_catalog.clock_timestamp();
begin
  if v_actor is null then raise exception 'Not authorized to edit this Intake note'; end if;
  perform public.assert_view_as_writes_allowed();
  select note.* into v_note from public.intake_notes note where note.id = target_note_id and note.deleted_at is null for update;
  if not found or not (select private.current_user_can_access_intake_notes(v_note.intake_request_id)) then
    raise exception 'Intake note is unavailable';
  end if;
  if v_note.author_profile_id <> v_actor then raise exception 'Only the original author may edit this Intake note'; end if;
  if target_expected_updated_at is distinct from v_note.updated_at then raise exception 'This note changed after you opened it. Refresh before saving again.'; end if;
  if v_body is null or pg_catalog.char_length(v_body) > 10000 then raise exception 'Enter an Intake note between 1 and 10000 characters'; end if;
  if v_body = v_note.body then return pg_catalog.jsonb_build_object('updated', false, 'reason', 'unchanged'); end if;

  select pg_catalog.concat_ws(' ', nullif(pg_catalog.btrim(profile.first_name), ''), nullif(pg_catalog.btrim(profile.last_name), ''))
    into v_actor_name from public.profiles profile where profile.id = v_actor and profile.status = 'active';
  if not found or v_actor_role is null then raise exception 'The active note author profile is unavailable'; end if;

  update public.intake_notes note
  set body = v_body, updated_at = v_changed_at, edited_at = v_changed_at
  where note.id = v_note.id;
  insert into public.intake_note_revisions (
    note_id, intake_request_id, action, note_author_profile_id, note_author_name, note_author_role,
    actor_profile_id, actor_name, actor_role, body
  ) values (
    v_note.id, v_note.intake_request_id, 'edited', v_note.author_profile_id, v_note.author_name, v_note.author_role,
    v_actor, v_actor_name, v_actor_role, v_body
  );
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (v_actor, 'intake_note.edited', 'intake_note', v_note.id, pg_catalog.jsonb_build_object('intake_request_id', v_note.intake_request_id));
  return pg_catalog.jsonb_build_object('updated', true);
end;
$$;

create or replace function public.delete_intake_note(target_note_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.app_role := (select private.current_user_intake_note_role());
  v_actor_name text;
  v_note public.intake_notes%rowtype;
  v_deleted_at timestamptz := pg_catalog.clock_timestamp();
begin
  if v_actor is null then raise exception 'Not authorized to delete this Intake note'; end if;
  perform public.assert_view_as_writes_allowed();
  select note.* into v_note from public.intake_notes note where note.id = target_note_id and note.deleted_at is null for update;
  if not found or not (select private.current_user_can_access_intake_notes(v_note.intake_request_id)) then
    raise exception 'Intake note is unavailable';
  end if;
  if v_note.author_profile_id <> v_actor and v_actor_role not in ('super_admin', 'admin') then
    raise exception 'Only the note author or an Admin may delete this Intake note';
  end if;

  select pg_catalog.concat_ws(' ', nullif(pg_catalog.btrim(profile.first_name), ''), nullif(pg_catalog.btrim(profile.last_name), ''))
    into v_actor_name from public.profiles profile where profile.id = v_actor and profile.status = 'active';
  if not found or v_actor_role is null then raise exception 'The active note actor profile is unavailable'; end if;

  update public.intake_notes note set deleted_at = v_deleted_at, deleted_by_profile_id = v_actor where note.id = v_note.id;
  insert into public.intake_note_revisions (
    note_id, intake_request_id, action, note_author_profile_id, note_author_name, note_author_role,
    actor_profile_id, actor_name, actor_role, body
  ) values (
    v_note.id, v_note.intake_request_id, 'deleted', v_note.author_profile_id, v_note.author_name, v_note.author_role,
    v_actor, v_actor_name, v_actor_role, v_note.body
  );
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details)
  values (v_actor, 'intake_note.deleted', 'intake_note', v_note.id, pg_catalog.jsonb_build_object('intake_request_id', v_note.intake_request_id));
  return pg_catalog.jsonb_build_object('deleted', true);
end;
$$;

create or replace function private.notify_intake_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campus_id uuid;
begin
  if tg_op = 'DELETE' then
    select request.campus_id into v_campus_id from public.intake_requests request where request.id=old.intake_request_id;
    v_campus_id := coalesce(v_campus_id,old.campus_id);
  else
    select request.campus_id into v_campus_id from public.intake_requests request where request.id=new.intake_request_id;
    v_campus_id := coalesce(v_campus_id,new.campus_id);
  end if;
  perform private.send_people_realtime_signal('people:admin', 'people_teams_invalidated');
  if v_campus_id is not null then
    perform private.send_people_realtime_signal('people:campus:' || v_campus_id::text, 'people_teams_invalidated');
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.notify_intake_note_change() from public, anon, authenticated, service_role;
create trigger intake_notes_private_realtime_invalidation
after insert or update or delete on public.intake_notes
for each row execute function private.notify_intake_note_change();

revoke all on function public.get_intake_notes(uuid, timestamptz, uuid, integer) from public, anon, service_role;
revoke all on function public.create_intake_note(uuid, text, uuid) from public, anon, service_role;
revoke all on function public.update_intake_note(uuid, text, timestamptz) from public, anon, service_role;
revoke all on function public.delete_intake_note(uuid) from public, anon, service_role;
grant execute on function public.get_intake_notes(uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.create_intake_note(uuid, text, uuid) to authenticated;
grant execute on function public.update_intake_note(uuid, text, timestamptz) to authenticated;
grant execute on function public.delete_intake_note(uuid) to authenticated;

commit;
