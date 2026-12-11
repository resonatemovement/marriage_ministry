-- Stage 3B.2: expose only the selected Couple's current/history Session
-- snapshots to a verified, read-only Couple View As context. This migration is
-- source-only until a separately authorized DEV migration/runtime review.

create function private.view_as_couple_case_id()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  view_context jsonb := private.get_current_view_as_context();
  subject_id uuid;
  target_case_id uuid;
  case_count integer;
begin
  if actor_id is null
    or view_context is null
    or view_context->>'actorProfileId' is distinct from actor_id::text
    or view_context->>'workspace' is distinct from 'couple'
    or view_context->>'readOnly' is distinct from 'true' then
    return null;
  end if;

  begin
    subject_id := (view_context->>'subjectProfileId')::uuid;
  exception when invalid_text_representation then
    return null;
  end;

  if subject_id is null
    or subject_id = actor_id
    or not private.view_as_subject_holds_workspace(subject_id, 'couple') then
    return null;
  end if;

  select pg_catalog.count(*)::integer
    into case_count
  from public.group_members member_row
  join public.groups couple_group on couple_group.id = member_row.group_id
  join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple_group.id
  where member_row.profile_id = subject_id
    and member_row.ended_at is null
    and couple_group.group_type = 'couple'::public.group_type
    and couple_group.active
    and (select pg_catalog.count(*) from public.group_members active_member
      where active_member.group_id = couple_group.id and active_member.ended_at is null) = 2;

  if case_count <> 1 then return null; end if;
  select counseling_case.id into target_case_id
  from public.group_members member_row
  join public.groups couple_group on couple_group.id = member_row.group_id
  join public.counseling_cases counseling_case on counseling_case.couple_group_id = couple_group.id
  where member_row.profile_id = subject_id
    and member_row.ended_at is null
    and couple_group.group_type = 'couple'::public.group_type
    and couple_group.active
    and (select pg_catalog.count(*) from public.group_members active_member
      where active_member.group_id = couple_group.id and active_member.ended_at is null) = 2;
  return target_case_id;
end;
$$;

create function public.get_view_as_couple_session_material_sessions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  authorized_case_id uuid := private.view_as_couple_case_id();
  result jsonb;
begin
  if authorized_case_id is null then return null; end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', case_session.id,
        'actualSequence', case_session.actual_sequence,
        'number', case_session.template_sequence_number,
        'title', case_session.title,
        'status', case_session.status::text
      ) order by case_session.actual_sequence
    ), '[]'::jsonb
  ) into result
  from public.case_sessions case_session
  join public.counseling_cases counseling_case
    on counseling_case.id = case_session.counseling_case_id
  where case_session.counseling_case_id = authorized_case_id
    and (
      (counseling_case.status = 'finished'::public.case_status and counseling_case.closed_at is not null
        and case_session.status in ('active'::public.case_session_status, 'completed'::public.case_session_status))
      or ((counseling_case.status <> 'finished'::public.case_status or counseling_case.closed_at is null)
        and case_session.status = 'active'::public.case_session_status)
    );

  return result;
end;
$$;

create function public.get_view_as_couple_session_material(target_case_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  authorized_case_id uuid := private.view_as_couple_case_id();
  result jsonb;
begin
  if authorized_case_id is null or target_case_session_id is null then return null; end if;

  select pg_catalog.jsonb_build_object(
    'session', pg_catalog.jsonb_build_object(
      'id', case_session.id,
      'actualSequence', case_session.actual_sequence,
      'number', case_session.template_sequence_number,
      'title', case_session.title,
      'status', case_session.status::text,
      'caseCompleted', counseling_case.status = 'finished'::public.case_status
        and counseling_case.closed_at is not null
    ),
    'materials', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'key', material.id,
          'persistedId', material.id,
          'blockType', material.block_type,
          'title', material.title,
          'richTextContent', material.rich_text_content,
          'url', material.url,
          'description', material.description,
          'resourceId', material.resource_id,
          'resourceVersionId', material.resource_version_id,
          'resourceCategory', material.resource_category,
          'resource', case when material.block_type = 'library_resource' and resource_version.id is not null
            then pg_catalog.jsonb_build_object(
              'id', material.resource_id,
              'title', coalesce(material.title, 'Resource'),
              'description', material.description,
              'category', material.resource_category,
              'archivedAt', null,
              'createdAt', '',
              'updatedAt', '',
              'canManage', false,
              'currentVersion', pg_catalog.jsonb_build_object(
                'originalFilename', resource_version.original_filename,
                'mimeType', resource_version.mime_type,
                'sizeBytes', resource_version.size_bytes,
                'uploadedAt', resource_version.created_at
              ),
              'previewUrl', null
            ) else null end
        ) order by material.position
      )
      from public.case_session_material_blocks material
      left join public.resource_versions resource_version
        on resource_version.resource_id = material.resource_id
        and resource_version.id = material.resource_version_id
      where material.case_session_id = case_session.id
    ), '[]'::jsonb)
  ) into result
  from public.case_sessions case_session
  join public.counseling_cases counseling_case
    on counseling_case.id = case_session.counseling_case_id
  where case_session.id = target_case_session_id
    and case_session.counseling_case_id = authorized_case_id
    and (
      (counseling_case.status = 'finished'::public.case_status and counseling_case.closed_at is not null
        and case_session.status in ('active'::public.case_session_status, 'completed'::public.case_session_status))
      or ((counseling_case.status <> 'finished'::public.case_status or counseling_case.closed_at is null)
        and case_session.status = 'active'::public.case_session_status)
    );

  return result;
end;
$$;

revoke all on function private.view_as_couple_case_id() from public, anon, authenticated, service_role;
revoke all on function public.get_view_as_couple_session_material_sessions() from public, anon, service_role;
revoke all on function public.get_view_as_couple_session_material(uuid) from public, anon, service_role;
grant execute on function public.get_view_as_couple_session_material_sessions() to authenticated;
grant execute on function public.get_view_as_couple_session_material(uuid) to authenticated;

comment on function public.get_view_as_couple_session_material_sessions() is
  'Returns only the selected Couple subject’s active Session, or active/completed Sessions after case completion, from immutable case-session records in a database-verified read-only Couple View As context.';
comment on function public.get_view_as_couple_session_material(uuid) is
  'Returns only pinned Couple-visible Session Material snapshot blocks for an authorized case-session id in a database-verified read-only Couple View As context. Library resources include metadata only; no file URL, signed URL, storage path, Homework, Counselor Material, or draft content is returned.';
