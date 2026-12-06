# View as User Stage 3A — Mutation Coverage Inventory

Status: source inventory for the unapplied migration `20261206070949_super_admin_view_as_read_only_guard.sql`. This documents the implemented enforcement boundary and the work still required before View as User activation. It is not a database-runtime verification.

## Database enforcement in this slice

- The forward migration installs row-level `BEFORE INSERT/UPDATE/DELETE` and statement-level `BEFORE TRUNCATE` triggers on every ordinary or partitioned base table currently in schema `public`, plus `storage.objects` when present.
- The trigger checks the real request `auth.uid()` against an active, unexpired private View As session. It serializes with Stage 1 session creation through the same transaction advisory lock. A write attempt fails with SQLSTATE `42501`; it does not alter RLS policies or normal-session grants.
- This covers direct authenticated PostgREST DML and writes performed by existing mutating RPCs / `SECURITY DEFINER` functions that touch those tables. Trigger checks run under a pinned empty search path and query the private session state as the function owner.
- Newly created public tables after this migration need the same trigger attached. Schema-drift verification must confirm that before activation; this migration does not add a global DDL event trigger.
- Service-role requests without the real actor's `auth.uid()` are not covered by table triggers. They require explicit server-side preflight before any privileged write or external side effect.

## Server Actions

The repository has 31 `"use server"` modules. Cookie-authenticated writes made by these modules to public tables/RPCs are covered at the database trigger boundary; this does not imply subject-scoped reads or a complete Server Action preflight. The modules inventoried are:

| Module | Stage 3A coverage / residual |
| --- | --- |
| `features/assessments/counselor-management-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/assessments/couple-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/auth/create-password-actions.ts` | Public-table writes are trigger-guarded; Auth credential changes need separate lifecycle review. |
| `features/auth/invitation-acceptance-actions.ts` | Public-table/RPC writes are trigger-guarded; Auth-side effects need separate review. |
| `features/auth/password-reset-actions.ts` | Auth email operation is not database DML; it is not yet preflight-guarded. |
| `features/auth/view-as-user-actions.ts` | Read-only target search; still no activation call. |
| `features/counseling-sessions/actions.ts` | Public-table/RPC mutations are trigger-guarded; user-triggered meeting email resend has an explicit preflight. |
| `features/counseling-sessions/homework-reopen-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/counseling-sessions/team-availability-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/couple-workspace/homework-participant-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/intake-request-form/submission-actions.ts` | Uses a privileged server client and sends notifications; not yet preflight-guarded. |
| `features/intake-requests/delete-actions.ts` | Uses privileged database/Auth/storage operations; not yet preflight-guarded. |
| `features/intake-requests/status-actions.ts` | Some invite flows perform Auth/email side effects; not yet preflight-guarded. |
| `features/notifications/homework-completion-admin-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/notifications/in-app-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/onboarding/actions.ts` | Public-table/RPC writes are trigger-guarded; profile-photo storage writes are not yet preflight-guarded. |
| `features/onboarding/handoff-actions.ts` | Token upload route has explicit preflight; handoff creation RPC is trigger-guarded. |
| `features/onboarding/management.ts` | Public-table/RPC writes are trigger-guarded; admin profile-photo storage writes are not yet preflight-guarded. |
| `features/people/detail-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/people/invitation-actions.ts` | Uses privileged Auth/email operations; not yet preflight-guarded. |
| `features/people/person-lifecycle-actions.ts` | Uses privileged Auth/storage operations; not yet preflight-guarded. |
| `features/prepare-enrich/actions.ts` | Public-table/RPC writes, if any, are trigger-guarded. |
| `features/resource-library/actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/session-builder/counselor-material-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/session-builder/move-content-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/session-builder/resource-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/session-builder/save-session-state.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/settings/campus-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/settings/intake-alert-settings-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/settings/reminder-settings-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `lib/auth/actions.ts` | Authentication/session lifecycle; ordinary sign-out remains available and does not switch identities. |

## Route Handlers (15)

| Route | Method | Stage 3A coverage / residual |
| --- | --- | --- |
| `app/api/case-sessions/[caseSessionId]/counselor-material-pdf/route.ts` | GET | Read endpoint; no View As subject-scoped access in Stage 3A. |
| `app/api/case-sessions/[caseSessionId]/materials-pdf/route.ts` | GET | Read endpoint; no View As subject-scoped access in Stage 3A. |
| `app/api/cron/homework-completion-notifications/route.ts` | GET | Independent cron/service work; no actor-bound mutation. |
| `app/api/cron/keep-alive/route.ts` | GET | Independent cron/service work; no actor-bound mutation. |
| `app/api/cron/meeting-reminders/route.ts` | GET | Independent cron/service work; no actor-bound mutation. |
| `app/api/cron/onboarding-reminders/route.ts` | GET/POST | Independent cron/service work; no actor-bound mutation. |
| `app/api/dev/homework-completion-notifications/route.ts` | POST | Explicit View As preflight before privileged notification processing. |
| `app/api/onboarding/photo-handoff/[token]/route.ts` | POST | Explicit View As preflight before privileged upload; unauthenticated token users remain allowed. |
| `app/api/session-builder/import-pdf/route.ts` | POST | Parse-only/review-first; no persistence. |
| `app/api/webhooks/resend/route.ts` | POST | Signature-verified provider webhook; not an actor session. |
| `app/people/[recordId]/prepare-enrich/[slot]/route.ts` | GET | Read-only signed URL. |
| `app/resource-library/[resourceId]/download/route.ts` | GET | Read-only signed URL. |
| `app/resource-library/[resourceId]/open/route.ts` | GET | Read-only signed URL. |
| `app/workspace/cases/[caseId]/prepare-enrich/route.ts` | GET | Read-only signed URL. |
| `app/workspace/prepare-enrich/route.ts` | GET | Read-only signed URL. |

## Identified page-load write paths

- Homework draft initialization uses `get_or_create_homework_draft_for_session`; the write targets public Homework tables and is rejected by the trigger while the authenticated actor is in an active View As session. The screen must be changed to a non-mutating read path in a later UI/read-access stage so it can render safely without attempting an initialization write.
- Assessment lifecycle operations write public assessment tables and are likewise trigger-guarded. Stage 3B must verify actual page-load behavior and ensure no automatic start occurs while reading as a subject.

## Not yet comprehensive — activation blockers

Before Stage 3C activation, add a shared preflight to every privileged user-initiated mutation path, including Auth invitation/identity operations, permanent profile/team/intake deletion, intake invite delivery, public intake submission invoked with an authenticated actor, profile-photo/admin storage writes, and Resource Library service-role upload/finalization/cleanup. The exact entrypoints are identified above; their auth/service-role side effects can occur without a public-table trigger carrying `auth.uid()`.

Also required before activation: subject-scoped read authorization across all pages, APIs, PDF/export/resource routes; verified active-group/team/campus/case/partner/resource binding; non-mutating page-load reads; schema-drift and trigger coverage checks; database-executed direct PostgREST/RPC/RLS tests; and genuine two-connection race/expiry tests. Stage 3A does not enable session creation, switch identities/workspaces, or mount the banner.
