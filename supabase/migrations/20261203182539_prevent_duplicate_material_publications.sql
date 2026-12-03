-- Keep the versioned Counselor Material publication baseline available to the editor,
-- and reject identical publications inside the same transaction that owns the version.
create or replace function public.get_counselor_material_draft(target_session_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  draft_row public.session_counselor_material_versions%rowtype;
  page_data jsonb;
  published_page_data jsonb;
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
  select version_number into published_number
  from public.session_counselor_material_versions
  where session_id = target_session_id and status = 'published'
  order by version_number desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into published_page_data
  from public.session_counselor_material_pages page
  join public.session_counselor_material_versions version on version.id = page.version_id
  where version.session_id = target_session_id and version.status = 'published'
    and version.version_number = published_number;
  return jsonb_build_object(
    'draftId', draft_row.id,
    'draftVersionNumber', draft_row.version_number,
    'publishedVersionNumber', published_number,
    'pages', page_data,
    'publishedPages', published_page_data
  );
end;
$$;
revoke all on function public.get_counselor_material_draft(uuid) from public, anon, authenticated;
grant execute on function public.get_counselor_material_draft(uuid) to authenticated;

create or replace function public.save_counselor_material_draft(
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
  published_version_id uuid;
  page_value jsonb;
  ordinal integer := 0;
  page_data jsonb;
  published_page_data jsonb;
  requested_content jsonb;
  published_content jsonb;
begin
  if actor is null
    or not (select private.current_user_has_role(array['admin', 'super_admin']::public.app_role[]))
    or (select private.current_user_has_role(array['couple']::public.app_role[])) then
    raise exception 'Not authorized';
  end if;
  if target_pages is null or jsonb_typeof(target_pages) <> 'array' or jsonb_array_length(target_pages) > 100 then
    raise exception 'Counselor Material pages must be a valid list';
  end if;

  -- Serialize all writes and publication checks for this Session. Concurrent requests
  -- then see the newly-created draft ID or the latest published version before acting.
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

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', page.value -> 'title', 'richTextContent', page.value -> 'richTextContent'
    ) order by page.ordinality), '[]'::jsonb)
  into requested_content
  from jsonb_array_elements(target_pages) with ordinality page(value, ordinality);
  select version.id, version.version_number into published_version_id, published_number
  from public.session_counselor_material_versions version
  where version.session_id = target_session_id and version.status = 'published'
  order by version.version_number desc limit 1;
  if publish_draft and published_version_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
        'title', page.title, 'richTextContent', page.rich_text_content
      ) order by page.position), '[]'::jsonb)
    into published_content
    from public.session_counselor_material_pages page
    where page.version_id = published_version_id;
    if requested_content = published_content then
      raise exception 'Counselor Material has no unpublished changes.';
    end if;
  end if;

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
  elsif published_version_id is null then
    select max(version_number) into published_number from public.session_counselor_material_versions
    where session_id = target_session_id and status = 'published';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into page_data from public.session_counselor_material_pages page where page.version_id = draft_row.id;
  select version.id, version.version_number into published_version_id, published_number
  from public.session_counselor_material_versions version
  where version.session_id = target_session_id and version.status = 'published'
  order by version.version_number desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into published_page_data
  from public.session_counselor_material_pages page
  where page.version_id = published_version_id;
  return jsonb_build_object('draftId', draft_row.id, 'draftVersionNumber', draft_row.version_number,
    'publishedVersionNumber', published_number, 'pages', page_data, 'publishedPages', published_page_data);
end;
$$;
revoke all on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_counselor_material_draft(uuid, uuid, jsonb, boolean) to authenticated;
