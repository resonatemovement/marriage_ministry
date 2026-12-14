# DEV clean-slate reset: preparation only

Target: Marriage Ministry DEV `lctkqjjkhpyootwvttvj`. No deletion is authorized by this document. No reset SQL has been run.

## Verified protected identities (read-only DEV query, December 11, 2026)

- Super Admin / Coach Auth user and profile: `fe83b7cd-7181-485f-9fca-8a09d025db1d`; both `super_admin` and `coach` roles are active.
- Active Coach Team: `72bb363b-6c4a-4a29-8a29-3c2c0319b1ec`; keep the group and all its membership history.
- The team's other **active** member is `59c2dedc-2333-447f-a9b5-69dc1e4cb6b7`, an active Coach with an Auth account. Deleting that account would break the protected two-person Coach Team. Preserve this identity, profile, Coach role, active membership, and account setup too. Two former members (`26e55e37-b4dd-42b0-8bdf-859e1045d465`, `6a8b7ef3-a98e-430a-a056-b7df89086049`) have ended membership rows and still have Auth accounts. Keep those identities while preserving the Coach Team's membership history; deleting either profile would cascade-delete its history row.
- The Coach Team is referenced by 19 case-assignment rows across three cases, including three active assignments. Removing those cases or assignments would alter the protected Coach relationship/history. Treat all three cases and their dependent records as protected until the owner explicitly decides whether that workload/history may be cleared.
- Verify account ownership with the owner before any reset. The database establishes roles and group relationships; it cannot independently prove which human controls the credentials.

## Current inventory

Read-only DEV counts: Auth users 47; profiles 47; roles 42; groups 23; memberships 43; cases 10; case assignments 96; intake requests 6; invitations 14; sessions 11; Homework assignments 10; Homework answers 24; assessment attempts 6; assessment responses 153; notification deliveries 73; in-app notifications 5; audit events 660; resources 11 and versions 11. No profile currently belongs to two active Counselor Teams. These are table totals, not deletion counts. Re-run immediately before any approved reset.

## SQL Editor preflight (read-only)

```sql
-- Confirm the intended DEV project in the SQL Editor before using these results.
select current_database(), current_user;

-- Verify the protected Auth identity, roles, Coach Team, and all current/historical members.
select p.id as profile_id, u.id is not null as auth_exists,
       array_agg(distinct r.role::text) as roles,
       array_agg(distinct g.id::text) filter (where g.group_type = 'coach_team' and g.active and m.ended_at is null) as active_coach_teams
from public.profiles p join public.profile_roles r on r.profile_id = p.id
left join auth.users u on u.id = p.id
left join public.group_members m on m.profile_id = p.id
left join public.groups g on g.id = m.group_id
where exists (select 1 from public.profile_roles x where x.profile_id = p.id and x.role = 'super_admin')
group by p.id, u.id order by p.id;

select m.profile_id, m.group_id, m.joined_at, m.ended_at, g.active, g.group_type,
       exists(select 1 from auth.users u where u.id = m.profile_id) as auth_exists
from public.group_members m join public.groups g on g.id = m.group_id
where g.id = '72bb363b-6c4a-4a29-8a29-3c2c0319b1ec'::uuid
order by m.joined_at;

-- Existing duplicates that would fail the new migration.
select m.profile_id, count(distinct m.group_id) as active_counselor_teams,
       array_agg(distinct m.group_id) as team_ids
from public.group_members m join public.groups g on g.id = m.group_id
where m.ended_at is null and g.active and g.group_type = 'counselor_team'
group by m.profile_id having count(distinct m.group_id) > 1;

-- Exact dependency graph. c=cascade, r=restrict, n=set null, a=no action.
select c.conrelid::regclass as child, c.confrelid::regclass as parent,
       pg_get_constraintdef(c.oid) as definition, c.confdeltype as delete_action
from pg_constraint c where c.contype = 'f'
  and (c.connamespace = 'public'::regnamespace or c.conrelid = 'auth.users'::regclass)
order by parent::text, child::text;

-- Triggers and RLS policies that may change delete behavior.
select event_object_schema, event_object_table, trigger_name, action_timing, event_manipulation
from information_schema.triggers where event_object_schema in ('public','auth')
order by event_object_schema,event_object_table,trigger_name;
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' order by tablename,policyname;
```

For exact totals, run `select count(*)` against `auth.users` and each target table after confirming the live catalog. Preserve `resources`, `resource_versions`, `sessions`, assessment definitions/versions/questions, campuses, and other shared templates/configuration unless each row is explicitly verified as disposable test data.

## Proposed scope and order, pending a reviewed deletion manifest

1. Take an encrypted DEV database backup plus Auth user export and verify restore access. Record counts and the two protected Auth IDs, Coach Team ID, all four membership rows, roles, and account settings. Create a row-level deletion manifest from the live FK graph and classify protected versus disposable records. The 96 observed FKs into Auth/users, profiles, groups, cases, and intake requests include many `RESTRICT` references; no generic cascade or `TRUNCATE` is safe.
2. Resolve the protected-team conflict first: retain the active Coach teammate and all Coach Team membership history, including the two former members' Auth/profile rows. Keep the 19 Coach Team case assignments and their three cases until their deletion is explicitly approved as compatible with preserving the existing Coach setup. Keep protected profile/role/invitation/account settings and any Coach Team relationship required for normal operation.
3. In a DEV-only transaction, lock or pause application writers, then delete **only manifest-listed disposable rows**, leaf to root according to the refreshed FK graph: notification/webhook/delivery and audit dependents; assessment answers/attempts and Homework response/version dependents; Session/case and assignment/history dependents; intake/invitation dependents; then unprotected memberships, teams, roles, and profiles. Preserve shared resources/templates, schema, migrations, configuration, and every protected row. Never disable triggers or RLS to force deletion. Roll back on any mismatch.
4. Verify protected rows and post-reset counts inside that transaction before commit. Auth account deletion through the supported Auth Admin API is a **separate phase** and cannot be atomic with the SQL transaction. Delete only manifest-listed unprotected Auth users after the database phase and verify each result; retain backups for recovery. Do not call the Auth API until this two-phase failure plan is approved.
5. Recheck both protected logins, roles, Coach Team, active teammate, membership history, permissions, and application navigation. Verify zero unintended case/intake/test notification rows, retained shared resources, and no orphaned or pending Auth cleanup. Keep migration history unchanged.

**Execution blocker:** the protected owner identity needs human confirmation, and the full row-level FK/dependency manifest plus backup/restore and Auth deletion runbook have not been approved. This is a plan, not an executable wipe script.
