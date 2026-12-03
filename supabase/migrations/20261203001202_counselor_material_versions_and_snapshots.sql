-- Counselor Material is a separate, versioned content domain. Each case session
-- pins the publication visible at activation; later publications never rewrite it.

create table public.session_counselor_material_versions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete restrict,
  unique (session_id, version_number),
  check ((status = 'published') = (published_at is not null)),
  check ((status = 'published') = (published_by is not null))
);

create unique index session_counselor_material_one_draft_per_session
  on public.session_counselor_material_versions(session_id) where status = 'draft';
create index session_counselor_material_published_latest_idx
  on public.session_counselor_material_versions(session_id, version_number desc) where status = 'published';

create table public.session_counselor_material_pages (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.session_counselor_material_versions(id) on delete cascade,
  page_id uuid not null,
  position integer not null check (position >= 0),
  title text not null default '',
  rich_text_content jsonb not null,
  unique (version_id, page_id),
  unique (version_id, position),
  check (char_length(title) <= 180),
  check (jsonb_typeof(rich_text_content) = 'object' and rich_text_content ->> 'type' = 'doc'
    and jsonb_typeof(rich_text_content -> 'content') = 'array'),
  check (octet_length(rich_text_content::text) <= 262144)
);

create table public.case_session_counselor_material_snapshots (
  case_session_id uuid primary key references public.case_sessions(id) on delete restrict,
  source_version_id uuid not null references public.session_counselor_material_versions(id) on delete restrict,
  pages jsonb not null check (
    case when jsonb_typeof(pages) = 'array' then jsonb_array_length(pages) > 0 else false end
  ),
  captured_at timestamptz not null default now()
);
create index case_session_counselor_material_source_idx
  on public.case_session_counselor_material_snapshots(source_version_id);

alter table public.session_counselor_material_versions enable row level security;
alter table public.session_counselor_material_pages enable row level security;
alter table public.case_session_counselor_material_snapshots enable row level security;

revoke all on public.session_counselor_material_versions,
  public.session_counselor_material_pages,
  public.case_session_counselor_material_snapshots from public, anon, authenticated;
grant select on public.session_counselor_material_versions,
  public.session_counselor_material_pages,
  public.case_session_counselor_material_snapshots to authenticated;
grant all on public.session_counselor_material_versions,
  public.session_counselor_material_pages,
  public.case_session_counselor_material_snapshots to service_role;

create function private.current_user_can_view_counselor_material_case(target_case_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
    and (select private.current_user_has_role(array['counselor', 'coach', 'campus_lead']::public.app_role[]))
    and not (select private.current_user_has_role(array['couple']::public.app_role[]))
    and exists (
      select 1
      from public.counseling_cases counseling_case
      join public.case_assignments assignment
        on assignment.counseling_case_id = counseling_case.id
       and assignment.assignment_type = 'counselor'
       and assignment.ended_at is null
      join public.groups assigned_team
        on assigned_team.id = assignment.assigned_group_id
       and assigned_team.active
      join public.group_members team_member
        on team_member.group_id = assigned_team.id
       and team_member.profile_id = (select auth.uid())
       and team_member.ended_at is null
      join public.profiles active_profile
        on active_profile.id = team_member.profile_id
       and active_profile.status = 'active'
      where counseling_case.id = target_case_id
        and counseling_case.status = 'active'
        and counseling_case.closed_at is null
    );
$$;
revoke all on function private.current_user_can_view_counselor_material_case(uuid) from public, anon;
revoke execute on function private.current_user_can_view_counselor_material_case(uuid) from authenticated;

create policy counselor_material_versions_admin_read
  on public.session_counselor_material_versions for select to authenticated
  using (
    not (select private.current_user_has_role(array['couple']::public.app_role[]))
    and (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
  );
create policy counselor_material_pages_admin_read
  on public.session_counselor_material_pages for select to authenticated
  using (exists (
    select 1 from public.session_counselor_material_versions version
    where version.id = version_id
      and not (select private.current_user_has_role(array['couple']::public.app_role[]))
      and (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
  ));
create policy counselor_material_snapshots_authorized_read
  on public.case_session_counselor_material_snapshots for select to authenticated
  using (
    not (select private.current_user_has_role(array['couple']::public.app_role[]))
    and (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
  );

create function private.counselor_material_has_text(target_node jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  child jsonb;
begin
  if jsonb_typeof(target_node) = 'object' then
    if target_node ->> 'type' = 'text' and nullif(btrim(target_node ->> 'text'), '') is not null then
      return true;
    end if;
    for child in select value from jsonb_each(target_node) loop
      if private.counselor_material_has_text(child) then return true; end if;
    end loop;
  elsif jsonb_typeof(target_node) = 'array' then
    for child in select value from jsonb_array_elements(target_node) loop
      if private.counselor_material_has_text(child) then return true; end if;
    end loop;
  end if;
  return false;
end;
$$;
revoke all on function private.counselor_material_has_text(jsonb) from public, anon, authenticated;

create function private.prevent_published_counselor_material_version_mutation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'published' then
    raise exception 'Published Counselor Material versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger prevent_published_counselor_material_version_mutation
  before update or delete on public.session_counselor_material_versions
  for each row execute function private.prevent_published_counselor_material_version_mutation();
revoke all on function private.prevent_published_counselor_material_version_mutation() from public, anon, authenticated;

create function private.prevent_published_counselor_material_page_mutation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  target_version_id uuid;
  target_status text;
begin
  target_version_id := case when tg_op = 'DELETE' then old.version_id else new.version_id end;
  select status into target_status
  from public.session_counselor_material_versions
  where id = target_version_id for update;
  if target_status = 'published' then
    raise exception 'Published Counselor Material pages are immutable';
  end if;
  if tg_op = 'UPDATE' and old.version_id <> new.version_id then
    perform 1 from public.session_counselor_material_versions
    where id = old.version_id and status = 'published' for update;
    if found then raise exception 'Published Counselor Material pages are immutable'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger prevent_published_counselor_material_page_mutation
  before insert or update or delete on public.session_counselor_material_pages
  for each row execute function private.prevent_published_counselor_material_page_mutation();
revoke all on function private.prevent_published_counselor_material_page_mutation() from public, anon, authenticated;

create function private.snapshot_counselor_material_on_case_session_activation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  selected_version_id uuid;
  page_snapshot jsonb;
begin
  if new.session_id is null or new.status <> 'active' then return new; end if;
  select version.id into selected_version_id
  from public.session_counselor_material_versions version
  where version.session_id = new.session_id and version.status = 'published'
  order by version.version_number desc limit 1 for share;
  if selected_version_id is null then return new; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'position', page.position,
      'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into page_snapshot
  from public.session_counselor_material_pages page
  where page.version_id = selected_version_id;
  if jsonb_array_length(page_snapshot) = 0 then return new; end if;

  insert into public.case_session_counselor_material_snapshots(case_session_id, source_version_id, pages)
  values (new.id, selected_version_id, page_snapshot)
  on conflict (case_session_id) do nothing;
  return new;
end;
$$;
create trigger snapshot_counselor_material_on_case_session_activation
  after insert on public.case_sessions
  for each row execute function private.snapshot_counselor_material_on_case_session_activation();
revoke all on function private.snapshot_counselor_material_on_case_session_activation() from public, anon, authenticated;

create function public.get_counselor_material_draft(target_session_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  draft_row public.session_counselor_material_versions%rowtype;
  page_data jsonb;
  published_number integer;
begin
  if auth.uid() is null
    or not (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
    or (select private.current_user_has_role(array['couple']::public.app_role[])) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from public.sessions where id = target_session_id) then
    raise exception 'Session is unavailable';
  end if;
  select * into draft_row from public.session_counselor_material_versions
  where session_id = target_session_id and status = 'draft';
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into page_data
  from public.session_counselor_material_pages page
  where page.version_id = draft_row.id;
  select max(version_number) into published_number from public.session_counselor_material_versions
  where session_id = target_session_id and status = 'published';
  return jsonb_build_object(
    'draftId', draft_row.id,
    'draftVersionNumber', draft_row.version_number,
    'publishedVersionNumber', published_number,
    'pages', page_data
  );
end;
$$;
revoke all on function public.get_counselor_material_draft(uuid) from public, anon, authenticated;
grant execute on function public.get_counselor_material_draft(uuid) to authenticated;

create function public.save_counselor_material_draft(
  target_session_id uuid,
  target_expected_draft_id uuid,
  target_pages jsonb,
  publish_draft boolean default false
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  session_status text;
  draft_row public.session_counselor_material_versions%rowtype;
  next_version_number integer;
  published_number integer;
  page_value jsonb;
  ordinal integer := 0;
  page_data jsonb;
begin
  if actor is null
    or not (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
    or (select private.current_user_has_role(array['couple']::public.app_role[])) then
    raise exception 'Not authorized';
  end if;
  if target_pages is null or jsonb_typeof(target_pages) <> 'array' or jsonb_array_length(target_pages) > 100 then
    raise exception 'Counselor Material pages must be a valid list';
  end if;

  select status into session_status from public.sessions where id = target_session_id for update;
  if not found or session_status = 'archived' then raise exception 'Session is unavailable'; end if;

  select * into draft_row from public.session_counselor_material_versions
  where session_id = target_session_id and status = 'draft' for update;
  if draft_row.id is distinct from target_expected_draft_id then
    raise exception 'Counselor Material Draft changed. Reload before saving.';
  end if;
  if draft_row.id is null then
    select coalesce(max(version_number), 0) + 1 into next_version_number
    from public.session_counselor_material_versions where session_id = target_session_id;
    insert into public.session_counselor_material_versions(session_id, version_number, created_by)
    values (target_session_id, next_version_number, actor)
    returning * into draft_row;
  end if;

  if exists (
    select 1 from jsonb_array_elements(target_pages) page(value)
    where jsonb_typeof(page.value) <> 'object'
      or case
        when jsonb_typeof(page.value) = 'object'
          then (select count(*) from jsonb_object_keys(page.value)) <> 3
        else true
      end
      or jsonb_typeof(page.value -> 'id') is distinct from 'string'
      or not coalesce((page.value ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$', false)
      or jsonb_typeof(page.value -> 'title') is distinct from 'string'
      or char_length(page.value ->> 'title') > 180
      or jsonb_typeof(page.value -> 'richTextContent') <> 'object'
      or page.value -> 'richTextContent' ->> 'type' <> 'doc'
      or jsonb_typeof(page.value -> 'richTextContent' -> 'content') <> 'array'
      or octet_length((page.value -> 'richTextContent')::text) > 262144
  ) then raise exception 'Each Counselor Material page must have a valid title and Rich Text document'; end if;
  if exists (
    select 1 from jsonb_array_elements(target_pages) page(value)
    group by page.value ->> 'id' having count(*) > 1
  ) then
    raise exception 'Counselor Material page IDs must be unique';
  end if;
  if publish_draft and (
    jsonb_array_length(target_pages) = 0
    or exists (
      select 1 from jsonb_array_elements(target_pages) page(value)
      where btrim(page.value ->> 'title') = ''
        or not private.counselor_material_has_text(page.value -> 'richTextContent')
    )
  ) then raise exception 'Every published Counselor Material page needs a title and content'; end if;

  delete from public.session_counselor_material_pages where version_id = draft_row.id;
  for page_value in select value from jsonb_array_elements(target_pages) loop
    insert into public.session_counselor_material_pages(version_id, page_id, position, title, rich_text_content)
    values (draft_row.id, (page_value ->> 'id')::uuid, ordinal, page_value ->> 'title', page_value -> 'richTextContent');
    ordinal := ordinal + 1;
  end loop;

  if publish_draft then
    update public.session_counselor_material_versions
    set status = 'published', published_at = now(), published_by = actor
    where id = draft_row.id;
    published_number := draft_row.version_number;
    select coalesce(max(version_number), 0) + 1 into next_version_number
    from public.session_counselor_material_versions where session_id = target_session_id;
    insert into public.session_counselor_material_versions(session_id, version_number, created_by)
    values (target_session_id, next_version_number, actor) returning * into draft_row;
    insert into public.session_counselor_material_pages(version_id, page_id, position, title, rich_text_content)
    select draft_row.id, page.page_id, page.position, page.title, page.rich_text_content
    from public.session_counselor_material_pages page
    where page.version_id = (select id from public.session_counselor_material_versions
      where session_id = target_session_id and status = 'published'
      order by version_number desc limit 1);
  else
    select max(version_number) into published_number from public.session_counselor_material_versions
    where session_id = target_session_id and status = 'published';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into page_data from public.session_counselor_material_pages page where page.version_id = draft_row.id;
  return jsonb_build_object('draftId', draft_row.id, 'draftVersionNumber', draft_row.version_number,
    'publishedVersionNumber', published_number, 'pages', page_data);
end;
$$;
revoke all on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) to authenticated;

create function public.get_case_session_counselor_material_snapshot(target_case_session_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare snapshot_data jsonb;
begin
  if auth.uid() is null
    or (select private.current_user_has_role(array['couple']::public.app_role[]))
    or not exists (
      select 1 from public.case_sessions case_session
      where case_session.id = target_case_session_id
        and case_session.status = 'active'
        and (
          (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
          or private.current_user_can_view_counselor_material_case(case_session.counseling_case_id)
        )
    ) then
    raise exception 'Not authorized';
  end if;
  select jsonb_build_object('sourceVersionId', snapshot.source_version_id,
    'capturedAt', snapshot.captured_at, 'pages', snapshot.pages)
  into snapshot_data
  from public.case_session_counselor_material_snapshots snapshot
  where snapshot.case_session_id = target_case_session_id;
  return snapshot_data;
end;
$$;
revoke all on function public.get_case_session_counselor_material_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.get_case_session_counselor_material_snapshot(uuid) to authenticated;
