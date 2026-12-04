-- Keep Page defaults in the saved, published curriculum. At activation, care staff
-- select Pages only; valid non-Page Session resources are captured automatically.

create or replace function public.get_published_session_material_options()
returns table (
  session_id uuid,
  block_id uuid,
  block_type text,
  block_position integer,
  label text,
  resource_category text,
  is_recommended boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.current_user_has_role(
    array['super_admin', 'admin', 'campus_lead', 'coach', 'counselor']::public.app_role[]
  ) then
    raise exception 'Not authorized';
  end if;

  return query
  select
    block.session_id,
    block.id,
    block.block_type,
    block.position,
    coalesce(
      nullif(btrim(block.title), ''),
      nullif(btrim(resource.title), ''),
      case block.block_type
        when 'rich_text' then 'Untitled Page'
        when 'video_link' then 'Video / Link'
        else 'Resource'
      end
    ),
    block.resource_category,
    block.is_recommended
  from public.sessions session_template
  join public.session_material_blocks block on block.session_id = session_template.id
  left join public.resources resource on resource.id = block.resource_id
  where session_template.status = 'published'
    and (
      block.block_type = 'rich_text'
      or (block.block_type = 'video_link'
        and coalesce(block.url ~* '^https?://(\[[0-9a-f:.]+\]|[[:alnum:]]+(-[[:alnum:]]+)*(\.[[:alnum:]]+(-[[:alnum:]]+)*)*\.?)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$', false))
      or (block.block_type = 'library_resource' and resource.current_version_id is not null)
    )
  order by session_template.sequence_number, block.position, block.id;
end;
$$;

revoke all on function public.get_published_session_material_options() from public, anon, authenticated;
grant execute on function public.get_published_session_material_options() to authenticated;

create or replace function private.snapshot_selected_session_material(
  target_session_id uuid,
  target_case_session_id uuid,
  target_selected_material_block_ids uuid[]
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_count integer;
  automatically_included_count integer;
begin
  target_selected_material_block_ids := coalesce(target_selected_material_block_ids, '{}'::uuid[]);

  if cardinality(target_selected_material_block_ids) <>
    (select count(distinct selected_id) from unnest(target_selected_material_block_ids) as selected(selected_id)) then
    raise exception 'Duplicate Session Page selection';
  end if;

  perform 1
  from public.session_material_blocks block
  where block.session_id = target_session_id
    and block.block_type = 'rich_text'
    and block.id = any(target_selected_material_block_ids)
  order by block.position, block.id
  for share;

  select count(*)::integer into selected_count
  from public.session_material_blocks block
  where block.session_id = target_session_id
    and block.block_type = 'rich_text'
    and block.id = any(target_selected_material_block_ids);

  if selected_count <> cardinality(target_selected_material_block_ids) then
    raise exception 'Selected Session Page is unavailable';
  end if;

  perform 1
  from public.resources resource
  join public.session_material_blocks block on block.resource_id = resource.id
  where block.session_id = target_session_id
    and block.block_type = 'library_resource'
    and resource.current_version_id is not null
  order by resource.id
  for share of resource;

  select count(*)::integer into automatically_included_count
  from public.session_material_blocks block
  left join public.resources resource on resource.id = block.resource_id
  where block.session_id = target_session_id
    and (
      (block.block_type = 'video_link'
        and coalesce(block.url ~* '^https?://(\[[0-9a-f:.]+\]|[[:alnum:]]+(-[[:alnum:]]+)*(\.[[:alnum:]]+(-[[:alnum:]]+)*)*\.?)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$', false))
      or (block.block_type = 'library_resource' and resource.current_version_id is not null)
    );

  if selected_count = 0 and automatically_included_count = 0 then
    raise exception 'Select at least one Session Material Page or ensure an eligible Session Resource is available';
  end if;

  insert into public.case_session_material_blocks(
    case_session_id, source_block_id, block_type, position, title, rich_text_content, url,
    description, resource_id, resource_version_id, resource_category
  )
  select
    target_case_session_id, block.id, block.block_type, block.position, block.title,
    block.rich_text_content, block.url, block.description, block.resource_id,
    resource.current_version_id, block.resource_category
  from public.session_material_blocks block
  left join public.resources resource on resource.id = block.resource_id
  where block.session_id = target_session_id
    and (
      (block.block_type = 'rich_text' and block.id = any(target_selected_material_block_ids))
      or (block.block_type = 'video_link'
        and coalesce(block.url ~* '^https?://(\[[0-9a-f:.]+\]|[[:alnum:]]+(-[[:alnum:]]+)*(\.[[:alnum:]]+(-[[:alnum:]]+)*)*\.?)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$', false))
      or (block.block_type = 'library_resource' and resource.current_version_id is not null)
    )
  order by block.position, block.id;
end;
$$;

revoke all on function private.snapshot_selected_session_material(uuid, uuid, uuid[])
  from public, anon, authenticated;

comment on function public.get_published_session_material_options() is
  'Returns ordered eligible content for published Sessions and default flags for Pages to authorized scheduling roles.';
comment on function private.snapshot_selected_session_material(uuid, uuid, uuid[]) is
  'Snapshots selected published Session Pages plus all eligible non-Page Session resources in authored order.';
