-- Preserve owner/recipient policies and add SELECT-only access for active
-- Super Admin actors. Application loaders still scope rows to the verified
-- selected Couple/participant while the Super Admin JWT remains auth.uid().
create policy in_app_notifications_super_admin_read
  on public.in_app_notifications for select to authenticated
  using ((select private.current_user_has_role(array['super_admin']::public.app_role[])));

create policy assessment_responses_super_admin_read
  on public.assessment_responses for select to authenticated
  using ((select private.current_user_has_role(array['super_admin']::public.app_role[])));

comment on policy in_app_notifications_super_admin_read on public.in_app_notifications is
  'Active Super Admins may read notifications; application View as User reads remain selected-recipient scoped.';
comment on policy assessment_responses_super_admin_read on public.assessment_responses is
  'Active Super Admins may read assessment responses; application View as User reads remain selected-participant scoped.';

-- Rollback: drop only these two policies; existing recipient/owner policies remain.
