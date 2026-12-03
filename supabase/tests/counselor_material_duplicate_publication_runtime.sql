-- DEV-only concurrency verifier. Run this file in two concurrent db-query calls.
-- Both calls use the current published page snapshot, expect a no-op rejection,
-- and roll back. No material, version, or case-session data is retained.
begin;

do $verify$
declare
  admin_id uuid;
  target_session_id uuid;
  expected_draft_id uuid;
  published_pages jsonb;
  error_message text;
begin
  select profile.id into admin_id
  from public.profiles profile
  join public.profile_roles role_row on role_row.profile_id = profile.id
  where profile.status = 'active' and role_row.role in ('admin', 'super_admin')
    and not exists (
      select 1 from public.profile_roles couple_role
      where couple_role.profile_id = profile.id and couple_role.role = 'couple'
    )
  order by profile.id limit 1;
  select version.session_id into target_session_id
  from public.session_counselor_material_versions version
  where version.status = 'published'
    and exists (
      select 1 from public.session_counselor_material_versions draft
      where draft.session_id = version.session_id and draft.status = 'draft'
    )
  order by version.session_id, version.version_number desc limit 1;
  select draft.id into expected_draft_id
  from public.session_counselor_material_versions draft
  where draft.session_id = target_session_id and draft.status = 'draft';
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', page.page_id, 'title', page.title, 'richTextContent', page.rich_text_content
    ) order by page.position), '[]'::jsonb)
  into published_pages
  from public.session_counselor_material_pages page
  join public.session_counselor_material_versions version on version.id = page.version_id
  where version.session_id = target_session_id and version.status = 'published'
    and version.version_number = (
      select max(latest.version_number) from public.session_counselor_material_versions latest
      where latest.session_id = target_session_id and latest.status = 'published'
    );
  assert admin_id is not null and target_session_id is not null and expected_draft_id is not null,
    'A published Counselor Material Session with its current draft is required';
  assert jsonb_array_length(published_pages) > 0, 'Published Counselor Material must have at least one page';
  perform set_config('request.jwt.claim.sub', admin_id::text, true);

  -- Give the second invocation time to snapshot the same published state before either publishes.
  perform pg_sleep(1);
  begin
    perform public.save_counselor_material_draft(target_session_id, expected_draft_id, published_pages, true);
    error_message := 'UNEXPECTED_SUCCESS';
  exception when others then
    get stacked diagnostics error_message = message_text;
  end;
  assert error_message = 'Counselor Material has no unpublished changes.',
    'Concurrent no-op publication did not return the expected rejection';
end;
$verify$;

rollback;
