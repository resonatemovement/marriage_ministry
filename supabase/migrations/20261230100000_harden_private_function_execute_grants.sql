-- Remove default PUBLIC execution from internal helpers and trigger functions.
-- Keep only the two authenticated helper grants required by Homework RLS.
revoke execute on function private.case_session_homework_complete(uuid, uuid) from public;
revoke execute on function private.case_session_homework_complete(uuid, uuid) from anon;

revoke execute on function private.current_user_can_manage_homework_assignment_revision(uuid) from public;
revoke execute on function private.current_user_can_manage_homework_assignment_revision(uuid) from anon;
grant execute on function private.current_user_can_manage_homework_assignment_revision(uuid) to authenticated;

revoke execute on function private.current_user_can_read_homework_assignment_revision(uuid) from public;
revoke execute on function private.current_user_can_read_homework_assignment_revision(uuid) from anon;
grant execute on function private.current_user_can_read_homework_assignment_revision(uuid) to authenticated;

revoke execute on function private.reject_acceptance_during_invitation_edit() from public;
revoke execute on function private.reject_acceptance_during_invitation_edit() from anon;

revoke execute on function private.reject_retired_campus_lead_counselor_assignment() from public;
revoke execute on function private.reject_retired_campus_lead_counselor_assignment() from anon;

revoke execute on function private.set_staff_invitation_position() from public;
revoke execute on function private.set_staff_invitation_position() from anon;

revoke execute on function private.validate_campus_lead_counselor_assignment() from public;
revoke execute on function private.validate_campus_lead_counselor_assignment() from anon;
