# View as User Stage 3A — Mutation Coverage Inventory

Status: source inventory for the unapplied migration `20261206070949_super_admin_view_as_read_only_guard.sql`, updated for Stage 3A.2. This documents the implemented enforcement boundary and work still required before View as User activation. It is not a database-runtime verification.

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
| `features/auth/password-reset-actions.ts` | Auth password-reset email is suppressed when the authenticated request is in View As; public response stays generic. |
| `features/auth/view-as-user-actions.ts` | Read-only target search; still no activation call. |
| `features/counseling-sessions/actions.ts` | Session lifecycle actions and user-triggered meeting email resend have explicit preflights before writes or email. |
| `features/counseling-sessions/homework-reopen-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/counseling-sessions/team-availability-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/couple-workspace/homework-participant-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/intake-request-form/submission-actions.ts` | Checks before service-role writes and notification dispatch; anonymous intake remains allowed. |
| `features/intake-requests/delete-actions.ts` | Checks before privileged intake/profile/Auth/Storage deletion. |
| `features/intake-requests/status-actions.ts` | Checks before status changes and invite/Auth/email delivery flows. |
| `features/notifications/homework-completion-admin-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/notifications/in-app-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/onboarding/actions.ts` | Checks before profile RPCs and service-role profile-photo writes. |
| `features/onboarding/handoff-actions.ts` | Checks before handoff creation and phone-photo upload; anonymous token use remains allowed. Direct Server Action export is independently checked. |
| `features/onboarding/management.ts` | Checks before profile RPCs and admin profile-photo Storage writes/removals. |
| `features/people/detail-actions.ts` | Public-table/RPC writes are trigger-guarded. |
| `features/people/invitation-actions.ts` | Checks before invite create/resend Auth/email work; shared delivery helpers check before Auth create/delete/email. |
| `features/people/person-lifecycle-actions.ts` | Checks before deactivate/reactivate and privileged permanent person/team deletion. |
| `features/prepare-enrich/actions.ts` | Entry actions delegate to guarded functions checking before signed-upload issuance/finalization and service-role Storage mutation. |
| `features/resource-library/actions.ts` | Entry actions delegate to guarded functions for reservation, signed-upload issuance, finalization, cancellation, cleanup, and metadata/archive/delete mutations. |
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

## Stage 3A.2 privileged preflight coverage

User-initiated privileged side effects now perform the shared database-verified preflight before external or service-role work: Auth identity creation/deletion and activation email delivery; password-reset email (while preserving the generic public response); invitation/intake workflows; permanent person/team/intake deletion; onboarding/profile-photo updates and phone handoff; Prepare & Enrich signed-upload issuance/finalization/replacement cleanup; Resource Library signed-upload issuance, finalization, cancellation, metadata/archive/delete and explicit cleanup retry; counseling session lifecycle actions and meeting-email resend; and the DEV notification test endpoint. Public intake checks before its privileged write/notification path. Remaining cookie-authenticated public-table/RPC writes rely on the unapplied database trigger migration.

The preflight checks the request's trusted Supabase session and calls the authenticated database guard; it accepts no browser View As flag. Missing/erroring guard RPCs fail closed for authenticated requests. Therefore, until the migration is applied, authenticated preflighted writes are intentionally unavailable rather than silently allowed. Anonymous phone-handoff tokens remain an intentional independent capability and are not treated as a View As identity. This is source coverage, not executed server/database proof.

## Remaining gaps and activation blockers

Before activation, apply and runtime-test the migration in authorized DEV and establish complete coverage against the current schema and entrypoints. Preflight and downstream Auth/email/Storage operations are separate requests, not atomic with View As start/revocation; the two-connection race remains unverified. Previously issued Supabase Storage signed-upload tokens are bearer capabilities usable directly until expiry without re-running application preflights. Preflight blocks new token issuance but does not revoke existing tokens; closing that interval is a Stage 3C architecture/security blocker before activation. Password changes through browser-side Supabase Auth recovery/activation flows also call Auth directly; they have no trusted server gate at the Auth endpoint, so that path requires explicit product/security treatment before claiming every Auth mutation is denied.

Also required before activation: subject-scoped read authorization across all pages, APIs, PDF/export/resource routes; verified active-group/team/campus/case/partner/resource binding; non-mutating page-load reads; schema-drift and trigger coverage checks; database-executed direct PostgREST/RPC/RLS tests; and genuine two-connection race/expiry tests. Actorless cron and signature-verified provider-webhook operations remain separate automated workflows and do not trust a browser bypass; service-role/system behavior still needs production-readiness review. Stage 3A does not enable session creation, switch identities/workspaces, or mount the banner.
