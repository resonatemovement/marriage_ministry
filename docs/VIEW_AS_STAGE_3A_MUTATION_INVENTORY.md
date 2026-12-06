# View as User Stage 3A — Mutation Coverage Inventory

Status: source inventory for the unapplied migration 20261206070949_super_admin_view_as_read_only_guard.sql, revised on December 6, 2026 to match the owner-approved request-path boundary. This is not a database-runtime verification.

## Enforcement boundary

- The migration does not install table-wide DML/TRUNCATE triggers or change RLS, table grants, or independent Super Admin capabilities.
- The database RPC public.assert_view_as_writes_allowed() validates the real authenticated actor against a database-verified active View As session and rejects a request-path preflight with SQLSTATE 42501. It takes no client-selected subject, workspace, or session ID.
- The application guard is enabled only when the server-only VIEW_AS_REQUEST_GUARD_ENABLED=true setting is deployed as part of the coordinated Stage 3C activation. It is currently off. Stage 1's public activation RPC remains disabled and private lifecycle functions remain unavailable to application roles; this keeps ordinary authenticated writes working before the Stage 3A RPC is installed.
- When enabled, missing or failing RPC verification fails closed. Stage 3C must deploy the preflight migration and server setting before enabling any activation path. The setting is not client controlled and does not itself activate View As.
- This is request-path protection only. It does not block direct PostgREST table DML or RPC calls made with the still-authenticated Super Admin JWT, and it cannot revoke previously issued Storage upload tokens. Any such path reachable from a future View As workspace must be removed, subject-scoped, or separately protected before activation.
- The approved boundary intentionally does not globally freeze unrelated Super Admin capabilities. Server actions that invoke the preflight are blocked while the actor has a verified active View As session; direct database access and the semantics of unrelated Super Admin tabs during that same session remain unresolved and are Stage 3C blockers. No claim is made that View As globally disables every Super Admin write capability.

## Mutation entrypoints

The source inventory continues to cover the existing Server Action modules and route handlers. Stage 3A.2 adds preflights before identified user-triggered Auth/email, intake, profile/team deletion, onboarding/photo, Prepare & Enrich, Resource Library, counseling lifecycle, and DEV notification-test side effects. Those preflights are dormant until the server guard setting is enabled.

Stage 3B.1 additionally protects the Couple-facing mutation entrypoints that a Couple Workspace could otherwise expose:

- features/couple-workspace/homework-participant-actions.ts: Homework save/submit checks the View As request guard before its persistence RPC.
- features/assessments/couple-actions.ts: assessment start, answer-save, and submit checks before their mutation RPCs.

Other Stage 3A.2 entrypoints are recorded in the prior inventory/history. Before activation, review all server actions, API handlers, and client calls reachable from the final Couple Workspace route. Any action used by that route must either be read-only or reject a verified View As request before mutation/external side effects. Actorless cron, signature-verified provider webhooks, and token handoff flows remain separate capabilities and are not treated as View As user actions.

## Stage 3B.1 read slice

public.get_view_as_couple_workspace_summary() accepts no arguments. It calls the database context validator, requires the real authenticated actor to match the verified context, requires workspace couple, and rechecks subject eligibility and active Couple membership. It returns only the case overview, two Couple display names, active Session summary, next meeting summary, and the selected subject's Homework status.

The RPC does not query or return partner answers, Homework answers, assessment results, emails, phone numbers, Counselor Material, or signed resource URLs. Ambiguous Couple memberships return null. The server loader verifies the trusted context and validates/project-limits the RPC result. This loader is not wired into a page or shell; no active-session banner, activation button, or impersonated workspace is mounted.

## Page-load behavior and remaining read work

- The new summary loader is a single read RPC after context verification and has no application-data write path. View As context validation may refresh the View As session's idle deadline; this is session-lifecycle bookkeeping, not Couple/counseling data.
- The Couple Workspace presentation is not mounted in View As. Before Stage 3C, all candidate page loads need an explicit audit for draft creation, assessment-attempt creation, notification, storage-token issuance, and other effects.
- The Super Admin's normal authenticated identity retains its ordinary RLS/role permissions. The new summary RPC enforces subject scope itself, but reusing ordinary Couple route queries or exposing direct client queries under the Super Admin identity could bypass Couple-specific RLS assumptions. Those paths are not enabled by this foundation.
- Still not implemented: Session Material page/resource reads and PDFs; Homework content and the selected partner's own answers; Couple-visible assessment status/results; Prepare & Enrich or other Couple Workspace reads. Counselor-only resources and partner-private answers remain excluded from this slice.
- Existing Couple reads continue to use their normal authenticated Couple identity and RLS. The View As RPC does not reuse those queries under the Super Admin identity and does not use a service-role data proxy.

## Verification prerequisites before activation

The focused Vitest coverage is source/unit coverage only. The new migration has not been applied and there is no database-executed or authenticated browser verification. Before any activation:

1. Review and apply the Stage 3A request-preflight migration followed by the Couple summary migration in authorized DEV only.
2. Execute rollback-only tests as authenticated for correct Couple subject isolation, unrelated Couple denial, non-Couple workspace denial, ineligible/expired context, and strict field projection; verify no writes to Couple data.
3. Verify ordinary Admin/Super Admin writes continue to work with activation disabled and fail closed when the request guard is explicitly enabled but unavailable.
4. Audit every page-load and mutation path in the eventual Couple Workspace UI; non-read actions must be unavailable and their server endpoints must reject View As before effects.
5. Complete the missing subject-scoped Session Material, Homework, assessment, and resource reads; test partner-private answer isolation and Counselor Material denial.
6. Perform authenticated DEV browser verification and separately review concurrency, session expiry/revocation, role-change invalidation, and migration drift. Do not enable Stage 3C before these gates pass.
