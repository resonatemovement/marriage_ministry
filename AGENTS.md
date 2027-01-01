# Agent Working Guide

## Standing Development Rules

- Complete approved tasks end to end; resolve routine implementation errors, test failures, and code corrections independently.
- Independently edit relevant code, shared components, tests, and documentation; prepare migrations and perform read-only DEV queries or safe rollback-only verification within approved scope.
- Require separate approval for migration application, destructive operations, real emails, dependency upgrades, permission changes beyond approved scope, merges, deployments, and Production access.
- New features must be additive by default. Do not modify, replace, hide, or remove previously approved functionality unless the owner explicitly approves that change.
- Before reporting completion, compare affected views with their previously approved behavior using Git history, `PROJECT_STATE.md`, and existing tests, then add regressions that protect that behavior.
- Preserve existing functionality, unrelated worktree changes, and all eight stashes.

## Infrastructure Cost and Environment Separation

- Target infrastructure cost is $0/month. Do not add paid subscriptions, upgrades, add-ons, or billable resources without explicit owner approval.
- Before creating infrastructure, verify provider free-tier eligibility for this application and account, available capacity, usage limits, terms, and billing implications. Stop and report any potential charge before proceeding.
- Keep hosted Vercel DEV and PROD projects separate, subject to confirmed free-tier eligibility. Localhost:3000 and hosted Vercel DEV must connect only to Supabase DEV; Vercel PROD must connect only to Supabase PROD. `main` deploys to Vercel DEV; `production` deploys to Vercel PROD. Verify branch and project targeting; prevent unintended cross-environment deployments.
- Never copy DEV business data, users, assessments, Session materials, or Storage objects to Production. Production releases and database mutations require explicit owner approval.
- Reuse the existing daily keep-alive implementation for both environments only when configured with each deployment's matching project credentials and provider terms/limits permit it. A keep-alive does not guarantee availability.

### Shared Admin and Campus Lead Functionality

- Shared Admin and Campus Lead functionality must use shared components, canonical queries, and canonical business rules wherever the behavior is genuinely shared.
- Implement and test changes to shared functionality across both workspaces.
- Keep presentation and interaction behavior consistent across Admin and Campus Lead views; differences must follow authorized permissions and campus scope.
- Never remove or relocate previously approved functionality without explicit owner approval.

## Project Principles

- Follow DRY, YAGNI, and KISS. Prefer simple, maintainable solutions and short, focused functions.
- Reuse existing components, utilities, hooks, types, validation, data access, and domain logic when reuse is real.
- Avoid duplication, speculative abstractions, dead files, unused exports, and unused dependencies.

**Reuse-first rule:** Before creating a new component, helper, hook, validator, editor, card shell, dialog, menu, state utility, or similar abstraction, first inspect the existing codebase for an implementation with the same responsibility. Reuse or extend the existing implementation when practical. Create a separate implementation only when there is a concrete behavioral or domain reason not to share. When a separate implementation is necessary, document the reason in the task handoff. Do not duplicate existing behavior merely to avoid a small refactor.

Prefer extracting a small shared primitive over creating parallel feature-specific copies, but do not force unrelated behaviors into a single over-generalized component.

## Architecture

- This is a strict TypeScript Next.js App Router application. Prefer Server Components and server-side data access; minimize client components and client JavaScript.
- Keep business and domain logic outside presentation components. Keep code feature-local until genuine reuse justifies promotion to shared modules.
- Role, status, and workspace concepts are centralized. Inspect existing code before creating parallel implementations.

## UI Conventions

- Use existing shadcn primitives for standardized controls. Do not introduce native `<select>` controls where shadcn Select exists.
- Preserve the current Resonate visual system and avoid unrelated redesign during functional work.
- Follow `docs/UI_STANDARDS.md` for action hierarchy and control presentation in new or materially changed UI. This is a forward-looking standard; application-wide remediation is a separate health-audit task.
- The authenticated application shell is the sole source of global page spacing: horizontal gutters are 20px by default, 32px at `sm`, and 40px at `lg`; top and bottom content padding use the matching 20px/32px/40px values. The spacing is inside the scrollable content area. `PageContainer` must not add another outer gutter or maximum-width cap to standard authenticated pages. Standard routes, all roles, nested details, Settings tabs, and View As fill the available shell content width; preserve narrower reading/form constraints only inside the shared outer boundary. Keep headers, breadcrumbs, actions, cards, tables, and workspace columns aligned to that boundary. Avoid page-specific outer padding, margins, caps, and nested gutter wrappers. The Dashboard may use a full-width surface header outside the padded content wrapper; its title and actions must use the same shared horizontal gutter definition, and its content must keep the shared vertical spacing.
- Primary filled buttons advance workflows (Begin/Continue Assessment, Open current Session, Save Changes); styled text links navigate to existing information (View Results, View History, View Intake Request, View completed Session). Preserve the established secondary, icon, destructive, and contextual action standards in `docs/UI_STANDARDS.md`.
- Workspace relationship cards must keep their established compact card layout and authorized text-link interaction pattern, including hover and keyboard-focus treatment. Reuse `WorkspaceRelationshipCard` where its count/list presentation fits; for a different compact relationship card, reuse its link behavior and established authorized destination rather than adding a new navigation pattern or redundant role label.
- Comparable summary cards use compact `p-5` (20px) padding at all viewport sizes. Keep internal spacing intentional, and avoid adding padding twice through nested wrappers. Informational text links omit trailing arrows; forward workflow actions may use them.
- Button/action controls should avoid decorative outlines or rings; keyboard focus must remain visible through a non-outline state. This does not broadly change form-field focus styling.
- Accessible labels, focus states, keyboard behavior, and field-level error states are required.
- On mobile and touch-primary devices, editable form controls must have a computed font size of at least 16px to prevent automatic focus zoom in iOS Safari. Preserve larger control typography and all desktop font sizes; do not disable intentional browser zoom.
- Numeric fields must follow project-wide numeric input conventions when introduced. Use AVIF by default for application image assets unless compatibility requires another format.
- Editable clock times must use the shared `TimeInput` (`components/ui/time-input.tsx`) and canonical validation/normalization in `lib/meeting-time-input.ts` plus `features/counseling-sessions/scheduling-validation.ts`. Sanitize actual input-change events, reject impossible hour/minute prefixes and invalid pasted times atomically without clamping, allow incomplete prefixes that can still become valid, provide immediate feedback for complete invalid values, and reject invalid submission on both client and server. Test component event handling as well as validation helpers. Do not add duplicate time-entry components or validation rules; route new time workflows through the shared component and server-side canonical validation.
- Editable dates must use the shared `DatePicker` (`components/ui/date-picker.tsx`). Keep its text field focusable and read-only so users select dates through the calendar; opening the field or calendar button, selecting and immediately dismissing, Escape/outside dismissal, selected-date indication, keyboard navigation, focus handling, date bounds, date-only formatting, and required/optional behavior belong to this shared component. Do not create parallel editable date pickers; preserve each workflow's existing server-side date validation and timezone semantics.

## Auth, Roles, and Workspaces

- Roles are independent and profiles may have multiple roles: `super_admin`, `admin`, `campus_lead`, `coach`, `counselor`, `couple`, and `author`.
- Campus Lead authority is explicitly campus-scoped; it never implies Coach authority.
- Authorized read-only navigation in View As must remain consistent with direct login while using the impersonated role's existing campus, assignment, and supervision scope. Preserve View As context across internal links, and never expand read/write permissions to fix navigation; all mutations remain blocked.
- View As uses one canonical lifecycle across application and database state: establish the validated, Auth-session-bound database session before setting the signed application cookie; validate actor, subject, workspace, expiry, and Auth-session binding before resolving effective identity; switch only the current Auth session's subject; end database context before clearing application state; and terminate the matching context on logout. Fail closed when either side cannot be synchronized. Independent Auth sessions must not read, replace, or end one another's View As context. Do not expose private lifecycle functions or accept client-selected actor identity as authorization.
- Campus Lead-to-Couple ownership targets the Campus Lead operational team, never an individual profile or a Coach/Counselor team.
- Super Admin is elevated capability, not a separate operational workspace. Explicit Admin remains Admin-first.
- Do not casually change multi-role workspace behavior. Active workspace is UX state only and never grants permission.
- Server authorization and Supabase RLS remain authoritative.

## Group and Team Invariants

- A Couple, Coach team, Counselor team, and Campus Lead team each represent exactly two individual users; each person has a separate Auth identity, profile, invitation, and login.
- A person must not belong to multiple active groups of the same operational type.
- Both Campus Lead team members have the `campus_lead` role, share one distinct Campus Lead team, and receive the same applicable campus scope. A Campus Lead team is distinct from Coach and Counselor teams.
- Group display names derive from member names and are not the permanent identity source of truth.
- Assignment and supervision history must be preserved.
- Operational roles remain distinct from Couple care assignments. A Couple has one active Counselor-of-record (`case_assignments.assignment_type = counselor`), fulfilled by an eligible Counselor, Coach, or Campus Lead team without changing that team's operational role.
- Reassigning the Counselor-of-record ends the previous active assignment and preserves history. Future operational-role changes must not rewrite historical Couple-care records.

## Invitation Rules

- Application-level invitation records are authoritative; Supabase Auth provides delivery and authentication only.
- Each invitation represents one individual. Grouped Couple, Coach, and Counselor invites create two individual invitations tied to one group.
- Valid statuses are `pending`, `accepted`, `expired`, and `revoked`; resend is an event, not a status.
- Only Admin and Super Admin may create invitations. Only Super Admin may invite another Super Admin.
- Grouped invites require two separate users. Campus must come from the active managed lookup.
- Delivery never implies acceptance. Partial delivery must be represented honestly.

## Homework Completion Notifications

- Resolve staff recipients only from the canonical active `case_assignments` row with `assignment_type = 'counselor'`, regardless of whether its assigned active team is a Counselor, Coach, or Campus Lead Team.
- Notify only currently eligible active members of that assigned team. Do not notify unrelated staff, unassigned Admin/Super Admin users, or staff whose only relationship is supervision.
- Each eligible member receives one email and one recipient-owned in-app notification per completed Homework cycle. Reopening and resubmitting creates a distinct cycle; duplicate events within a cycle must remain idempotent.
- Reuse the existing completion-cycle recipient snapshot, email delivery pipeline, in-app notification model, bell/history, and recipient-scoped Realtime invalidation. Do not create a parallel notification or role-specific workflow.

## Supabase and Security

- RLS is authoritative. Do not weaken RLS to make a UI or verification pass, and keep `anon` access minimal.
- View As database reads must derive the effective subject from the active private View As session, never from client-supplied profile IDs or role claims. Narrow read RPCs must verify the active Super Admin actor and recheck the subject's role and existing data scope; preserve the ordinary direct-login RPC and deny mutations.
- Service-role/secret credentials are server-only and must never reach browser code. Prefer narrow `SECURITY DEFINER` helpers or RPCs over broad grants where needed.
- Database RPCs that invoke session validators or helpers that lock or update rows must use volatility compatible with those effects. Do not declare such an RPC `STABLE` or `IMMUTABLE`; verify PostgREST runtime transaction behavior with an authenticated request, because stable SQL RPCs can run in read-only transactions and fail on `SELECT ... FOR UPDATE` or writes.
- Never store Auth invite tokens, magic-link tokens, secrets, or credentials in application tables. Preserve the existing audit-event system.
- Treat schema, grants, RLS, and destructive changes as narrow, reviewable work. DEV and PROD are separate; do not touch PROD unless explicitly instructed.

## Email Delivery Architecture

- Resend is the sole email delivery provider. Application email must use the shared server-only Resend provider and canonical environment/recipient routing policy; do not add another provider or send around the routing boundary from an action, cron, retry, resend, database function, or Edge Function.
- Supabase Auth remains responsible for secure activation, recovery, and password-reset token generation and verification. Auth email is delivered through Resend SMTP; never construct Auth tokens or replace Auth delivery with hand-built credential links.
- Application-initiated Supabase Auth email calls must preflight the canonical environment/recipient policy before invoking Auth. Preserve generic password-reset responses so this check does not reveal account existence. Client calls made directly to public Supabase Auth endpoints do not pass through application preflight; do not claim recipient allowlisting is platform-enforced unless a separately approved Auth-level control covers those endpoints.
- For current DEV testing, the owner accepts application-level Auth email safeguards while retaining Supabase Auth with Resend SMTP. Direct public Auth API requests remain outside that guard; platform-level recipient enforcement is an explicit pre-Production release gate. Do not replace SMTP or add an Auth hook without separate approval.
- Local and deployed DEV delivery must fail closed unless the exact Resonate DEV deployment/project identity and explicit DEV test mode are verified. Direct DEV delivery is limited to the configured synthetic-recipient allowlist. Never redirect an email to a test sink; a non-allowlisted recipient is blocked without calling Resend. Preview delivery is blocked unless the exact approved DEV Preview identity, explicit Preview test mode, and allowlisted recipients are verified. Production may use intended recipients only after both the configured Production Vercel project and Supabase project identities match. Unknown or mismatched environments are blocked.
- Routing decisions and delivery records must distinguish intended recipients, actual routed recipients, and allowlisted, production, or blocked outcomes without logging credentials or unnecessary message content. Preserve historical sink delivery records without rewriting them. Preserve provider message IDs, templates, attachments, idempotency, delivery history, retries, recipient authorization, and resend behavior.
- Keep a focused automated architecture guard over application and controlled-test source: only the shared Resend adapter may submit email through the Resend API; all application senders must pass through the canonical routing policy (including onboarding's policy-wrapping provider); no alternative provider SDK, direct transport, email send from a database function/Edge Function, or sink-routing implementation may be introduced. The guard must also cover Supabase Auth preflights and the controlled invitation-delivery verifier.
- Keep provider calls mocked in tests. Never use hosted DEV/PROD for application-side tests that can send email without separately approved, verified synthetic-recipient controls.
- Keep direct public Supabase Auth API recipient enforcement and hosted DEV/Preview/Production environment identity verification as explicit pre-Production release gates until separately verified and approved; do not infer direct endpoint enforcement from application preflights.
- Meeting cancellation email is emitted only after the authorized cancellation RPC succeeds and the confirmation is submitted. A dismissed dialog or failed cancellation must never dispatch mail. Preserve the meeting's stable calendar UID and advance its sequence for cancellation/rescheduling; use an ICS `METHOD:CANCEL` event with `STATUS:CANCELLED`. Cancellation state must suppress scheduled reminders and stale invitation/reminder resends while retaining per-partner delivery tracking and resend authorization.
- An upcoming Meeting is future-dated (`starts_at >= now`), incomplete, and not cancelled. When several eligible Meetings exist, select the nearest by start time. Keep cancelled Meeting details available in current-session and historical views, but never show them as upcoming. Client selectors and authorized SQL oversight projections must use the same rule.

## Generated Types

- Never hand-edit generated Supabase types. Regenerate when tooling and permissions allow.
- If generation is blocked, isolate the narrowest safe typed boundary and do not use `any` as a workaround.

## Testing and Validation

- Add focused regression tests for changed behavior. Normal checks are TypeScript, ESLint, Vitest, and `git diff --check`.
- Run Knip and the production build when relevant. Run Supabase/DEV verification scripts when backend behavior changes, and perform browser/manual verification when tooling is available.
- Automated verifiers that create temporary persisted records must track and clean their own records; temporary verifier fixtures must not remain visible in normal DEV data. Persistent `DEV Test` fixtures are separate and must never be deleted.
- Do not install heavy testing or browser tooling for a small task without explicit approval.

### Local Supabase database testing

- The user declined Docker and other container tooling. Do not install, recommend, or require Docker, Podman, or another container runtime.
- Do not install/upgrade the Supabase CLI, initialize a native/local stack, download runtime services, or add database-testing infrastructure unless the user explicitly reauthorizes it. The N4A.5C local-runtime assessment is historical; it is not current authorization to set up that runtime.
- For the approved Homework notification work, rely on the already completed rollback-only linked DEV verification plus focused automated tests with mocked provider responses. Do not represent those sequential SQL checks as genuine multi-session concurrency verification; CC-01–07 remain unverified until separately authorized and safely executable.
- Never use hosted DEV/PROD for application-side tests that can send email. Keep provider calls mocked unless explicit live-email approval is given. Before any future deployment that could enable sending, verify the dedicated DEV project/ref, cron secret, strict synthetic-recipient allowlist, webhook secret, and schedule behavior.
- Do not alter hosted project links, environment values, schedules, or database state without explicit task approval. If a required migration or external configuration is not authorized, leave it pending and report the exact next approval step.

Current verification commands:

- `npm run verify:supabase`
- `npm run verify:test-users`
- `npm run verify:invitations`
- `npm run verify:invitation-delivery`
- `npm run verify:supervision`

## Process Management

- Use explicit, appropriate timeouts for Supabase CLI and any subprocess that can run for more than a moment. Record task-owned process IDs, parent/child relationships, purpose, and expected lifetime while they run.
- Own cleanup on success, failure, interruption, and timeout. Before reporting completion, verify all temporary task-owned processes have exited; report any process intentionally left running.
- If a task-owned process remains unexpectedly, inspect its operation state and resource use. Prefer graceful termination only after verifying that it is safe. Escalate unresolved or unsafe termination decisions to the owner.
- Never terminate an active migration, database transaction, or write operation solely because a timeout elapsed. First establish whether the operation is still active, what it is doing, and whether termination is safe; do not use timeout wrappers that blindly kill database work.
- Do not use broad process-killing commands. Preserve legitimate application servers, browser sessions, and unrelated processes.
- Process diagnostics must not expose credentials, connection strings, access tokens, environment secrets, or sensitive command arguments. Report only the process details needed to establish task ownership and cleanup.
- The CHATGPT HANDOFF REPORT must include a **Process Management** subsection within section 5 (`Validation Results`) to preserve the required eight numbered sections. Report task-owned subprocesses, timeout protections, cleanup verification, unexpected lingering processes, intentionally retained processes, and database termination precautions. Do not report PASS while an unexpected task-owned process remains unresolved.

## Efficiency and Assignment Time Budgets

- Establish an explicit time budget for every assignment. Default budgets: small fixes/documentation 5–10 minutes; standard implementation 10–20 minutes; complex security/database work 15–25 minutes; exceptional investigations 20–30 minutes.
- Make at most two attempts at the same failing approach. Before creating fixtures, verify prerequisites and safe cleanup. Prove the smallest operation works before expanding a test.
- Persist sanitized evidence incrementally. After context compaction, reassess elapsed time, progress, and remaining scope. Do not repeat verified work without a specific justification.
- Prefer canonical functions and existing testing tools; avoid elaborate temporary infrastructure. Stop expanding scope when the time budget is reached, but finish necessary safe cleanup before reporting.
- Require owner approval to extend an investigation beyond its budget. Every handoff reports elapsed time, retries, completed scope, and deferred scope.

## Git and Task Discipline

- Stay on the branch specified by the task. Do not create, merge, delete, commit, push, deploy, or touch PROD unless explicitly asked.
- Keep each task narrowly scoped. Do not make extra UX or product decisions beyond the approved request.
- If configuration, permissions, or external state blocks safe progress, stop and report the blocker instead of guessing.

## CHATGPT HANDOFF REPORT

Follow the global CHATGPT Handoff Report Contract for the exact heading, eight-section order, single-copyable-block format, and completion notification. Include Marriage Ministry-specific details in the corresponding sections.

## Project State Updates

`PROJECT_STATE.md` must be updated before every coding-agent task is considered complete. For every implementation, fix, refactor, migration, validation milestone, or Git milestone:

- Preserve accurate information and revise stale sections instead of duplicating them.
- Record relevant implementation changes, product and architecture decisions, validation actually performed, current branch and Git state, known risks or outstanding browser/manual verification, and exact next steps.
- Do not claim tests that were not run, migrations that were not applied, commits or pushes that did not occur, or browser behavior that was not manually verified.

The final report must explicitly confirm that `PROJECT_STATE.md` was updated when this instruction requires a project-state change.

## Audible Completion

- Follow the global CHATGPT Handoff Report Contract's completion notification at the end of every task, including blocked or failed tasks. Report if speech fails; this does not change implementation status.

## Documentation Precedence

- `AGENTS.md` governs agent working conventions. Authoritative product and domain details remain in project docs, source code, and migrations.
- A task-specific explicit instruction wins over this guide. When unsure, inspect existing code and documentation before inventing behavior.

## Dependency installation safety

- Before any dependency installation, removal, or update command, explicitly verify the intended absolute working directory and target package manifest. Never rely on the previous shell working directory.
- Keep standalone tooling installations outside application repositories unless explicitly approved.
- Stop affected development servers before changing application dependencies. Afterward, verify package manifests and lockfile remain as authorized and installed dependency versions match the lockfile.
