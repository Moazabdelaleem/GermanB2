# Platform foundation: architecture, auth and security

## Current architecture / audit disposition

The existing product is retained: the original dashboard, ten A2 lessons, content repository, all learning activities, local progress and import/export screens remain. The dependency-free static app has been moved to a Vite build with small domain, auth and cloud-data modules; it is not a React rewrite or a microservice system.

| Area | State | Notes |
|---|---|---|
| Curriculum/content | Working locally | `content.js` remains the seed. Local answers are still shipped to the browser and are suitable only for practice, not high-stakes testing. |
| Lesson and exercise flow | Improved, local fallback | Shared grader accepts punctuation/case variation, keeps answer history, supports resume, and flags missing/ambiguous keys. |
| Recommendation | Improved | Deterministic: repeated mistake, recent failed attempt, then prerequisite-ready lesson. No random recommendation. |
| Authentication | Client integration configured, **end-to-end provider behavior unverified** | User-supplied project URL/public key are in ignored `.env.local`; a read-only Auth health request returned HTTP 200. No password/session flow, email delivery or OAuth has been tested. |
| Cloud learning data | Client integration scaffolding, **live provider unverified** | Per-user attempts and lesson progress sync through the authenticated Supabase client. Mock-based unit tests are not evidence of provider success; use `npm run test:staging` only against a disposable staging project. |
| Authorization | Migration present, **database application/RLS unverified** | SQL enables RLS, scopes learner rows, isolates private answer keys and blocks client role grants. The migration has not been applied to a live Supabase/Postgres project here. |
| Admin/CMS | Partial schema only | Content tables/roles/audit schema exist, but no production admin screens or content review workflow. |
| Premium/payments/AI | Not connected | Plan/transaction tables and entitlement helper are scaffolding only. No payment or AI requests/keys exist. |
| UX/accessibility | Automated browser checks passed; manual AT review pending | Chrome exercised all navigation pages and core activity flows, responsive widths and mobile menu; axe WCAG 2.1 A/AA reported zero violations on audited pages. Screen-reader and manual keyboard testing remain launch checks. |

## Modular monolith layout

- `index.html`, `styles.css`, `accessibility.css`: shell, existing product styles, accessibility/account refinements.
- `app.js`, `content.js`, `learning-core.js`: retained vanilla UI, bundled original curriculum, and pure domain logic.
- `src/bootstrap.js`: Supabase browser client setup and state-sync lifecycle.
- `src/auth-controller.js`: provider-backed registration, sign-in, email verification messaging, password recovery/update, logout and optional Google OAuth.
- `src/cloud-repository.js`: authenticated, user-scoped attempt/progress reads and writes. It never uses a service-role key.
- `supabase/migrations/`: relational schema, indexes, trigger and RLS policies.
- `tests/`: content, grading, recommendation, sync behavior and static RLS regression tests.

The learner's offline state stays in localStorage as a fallback. Once a user signs in to a configured Supabase project, existing local attempts/progress are inserted into the authenticated user's tables and remote history is merged. Attempt records are append-only for clients; progress is an upsert with a no-downgrade completion rule. Sync currently caps a single pull at 10,000 attempts and 1,000 progress rows; this explicit boundary should be replaced by cursor pagination for larger accounts.

**Data detail:** submitted exercise answers are included in synced `exercise_attempts`; that includes writing text and speaking transcripts/ratings submitted in those studios. The broader writing/speaking history view and preferences remain local. The dialog explains that practice answers sync, but a complete privacy notice, consent settings, account/cloud deletion and cloud export are still required.

## Authentication setup

1. Create a Supabase project and apply `supabase/migrations/202612290001_platform_foundation.sql` using the Supabase CLI/dashboard in a disposable staging project first.
2. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_APP_URL` from `.env.example`. The anon key is public by design; RLS is mandatory. Never use a `service_role` key in any `VITE_*` setting or browser bundle.
3. Configure Supabase Auth email confirmation, SMTP, password policy, site URL and redirect allowlist for localhost and production. Reset and verification redirects use the configured app URL.
4. For optional Google OAuth, enable Google in Supabase, set its provider credentials in Supabase's secret configuration, add approved callback URLs, and set `VITE_GOOGLE_OAUTH_ENABLED=true`.
5. Test signup → verify email → login → refresh → password reset/update → logout using test accounts. The default local build reports auth disabled when settings are absent; it does not pretend a local account is secure.

## Phase 2 staging verification (current status)

**Do not interpret the browser/unit suite as a successful Supabase integration.** The user identifies `yqdupzepupvlgvxhcbxx` as staging and `mppzqecgclcerqogmnwr` as production. Staging URL/public key and privileged connection values are in ignored `.env.staging.local`; a read-only Auth health request returned HTTP 200. The production URL/public key are in ignored `.env.local`. The CLI 3.8.0 is installed and initialized. The staging migration was applied with the CLI and a subsequent dry run reported the database up to date. With the staging CA configured, the live harness verified all 24 tables, RLS flags, policy count and required grants; it then stopped because Supabase Auth rejected the configured admin key as invalid. No test user or fixture was created, and no behavioral RLS/sync assertion has passed.

For a newly created staging project or future migration, authenticate the installed CLI locally, link the staging project and apply migrations through its migration ledger:

```powershell
supabase link --project-ref <STAGING_PROJECT_REF>
supabase db push
```

Use the staging-only values in ignored `.env.staging.local`; never put service credentials in chat, source files, or `VITE_*` variables. Run `npm run test:staging`. It performs real API/Postgres checks, creates two disposable confirmed users and a temporary published question/answer key, tests cross-user reads/writes, auth/password/session operations, attempt immutability, progress conflicts and persistence, and deletes fixtures in `finally`. If Node rejects the PostgreSQL certificate chain, download the staging project's CA PEM from Supabase, store it locally, and set optional `SUPABASE_STAGING_DATABASE_CA_CERT_PATH` in `.env.staging.local`. Certificate verification stays enabled. Email verification delivery, actual password-reset email receipt, Google OAuth and browser-based auth still need a configured provider/inbox and manual or separate E2E verification.

If the staging script is missing configuration it exits 2 and reports **UNVERIFIED**; that is a preflight gate, not a passed integration. Never point it at production. If a failed run leaves fixtures, inspect the staging project before cleanup.

### Zero-cloud-cost local Supabase validation

If hosted staging spend is not acceptable, the CLI can run real Supabase Auth/Postgres/PostgREST locally in containers. This has no Supabase hosting charge and needs no hosted Supabase project, but it is **local integration testing, not hosted-staging certification**. It cannot prove production email delivery, OAuth, managed-network settings, or hosted-provider behavior. Docker Desktop has its own license: it is free for personal use and qualifying small businesses (under 250 employees **and** under $10M annual revenue); other commercial organizations may need a paid plan. See [Docker's license terms](https://docs.docker.com/subscription-billing/desktop-license/). Hardware/power are outside this estimate.

From `D:\German`, with a Docker-compatible runtime installed and running:

```powershell
npx supabase start
npx supabase db reset
npx supabase status
```

The CLI is installed and `npx supabase init` has added `supabase/config.jsonc` alongside the existing migration. `npx supabase db reset` is destructive **to the local Supabase database only** and applies the repo migrations. Do not link this local setup to a hosted project and do not use `--remote`.

Copy `staging.env.example` to `.env.staging.local`, then fill it with the local API URL, `anon` key, `service_role` key, and database URL shown by `npx supabase status`, plus the exact ownership confirmation already in the template. The standard local API/database ports are commonly `54321`/`54322`, but copy the values the CLI actually prints. Keep these local keys in `.env.staging.local`; it is git-ignored. Then run:

```powershell
npm run test:staging
```

The harness contacts the local Supabase services (not mocks), exercises two disposable accounts, RLS, sync/conflict/persistence and cleans fixtures. For manual UI signup/verification/reset tests, optionally put the local API URL and **anon** key only in ignored `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, start `npm run dev`, and use the local email catcher URL printed by `npx supabase status`; confirmation/reset messages are captured locally rather than sent. Never put the service-role key in `.env.local` or a `VITE_*` variable. Google OAuth still needs provider credentials and cannot be verified with zero external setup. Stop the local containers with `npx supabase stop` when finished.

### Readiness ledger

- **Passed:** unit suite, actual local Chromium regression suite, axe automated checks (0 WCAG 2.1 A/AA violations), six viewport-width overflow checks, production build and production dependency audit; details below.
- **Currently failed:** none in the latest local test runs. Earlier browser failures are preserved below with the fixes that made the final runs pass.
- **Passed:** staging migration applied and CLI dry-run confirmed no pending migrations; live catalog checks confirmed all 24 application tables, RLS enabled, policy set present, required attempt grant and restricted answer-key grant.
- **Unverified:** Auth user creation/sign-in/password flow, multi-account RLS behavior, cloud sync/conflicts/persistence, email delivery and OAuth. The harness stopped at Auth admin user creation because the configured admin API key was rejected as invalid; no fixtures were created.
- **Security concerns:** no production/staging RLS proof; Supabase SDK session material is client-side/localStorage (not HttpOnly cookies); submitted answers/transcripts sync to Supabase after sign-in; inline event handlers and `innerHTML` remain; CSP, manual XSS review, cloud account deletion/export and privacy/retention review are absent.
- **Launch blockers:** correct the staging admin API key and pass the live two-account test, validate email confirmation/reset and any enabled OAuth provider, perform manual keyboard/screen-reader review, and complete operational/privacy/security reviews listed below. Do not launch paid/private services on static test evidence alone.

Supabase Auth stores password hashes and manages sessions. The browser SDK persists its session client-side; this is not an HttpOnly-cookie BFF. For a stricter production threat model, put auth/session exchange behind a server-side BFF and use secure, HttpOnly, SameSite cookies. Never expose provider service credentials.

### Roles and premium

The auth-user trigger provisions `student`. Admin and `premium` roles cannot be granted by client inserts/updates. Provision these using a trusted operator/service-role workflow with audit logging. `public.is_platform_admin()` and `public.has_active_plan()` are narrowly scoped helpers; no client premium UI is considered authorization. No current screen exposes paid functionality. Production premium routes/Edge Functions must verify entitlement server-side and enforce quotas/rate limits there.

### Row-level policy model

- Public readers can select only published and verified curriculum/resources. Question answer keys are separate and have admin-only RLS; options do not expose correctness.
- Profile/preferences, session/progress, mistakes, flashcards, notifications, assessment results and attempts are scoped to `(select auth.uid())` (admin read where specified).
- Exercise attempts are client insert/select only; no client update/delete policy exists. Subscription/payment writes are revoked from `anon`/`authenticated`; use a trusted provider webhook/service function.
- Role table has no learner write policy and client DML is revoked. Do not grant the service-role key to the app.

RLS policies are defense-in-depth, not a substitute for provider configuration. The migration has been applied to the staging Postgres instance, but policy behavior has not yet been verified by the live two-account harness; static tests are not integration security tests.

## Database model

The migration creates profiles/preferences/roles; versioned lessons/questions/vocabulary; lesson sections, question options and private answer keys; resources/attachments; subscriptions/transactions; sessions, user progress and immutable attempts; mistakes, spaced-card records, assessments/results, achievements/notifications and admin audit events. Foreign keys, unique constraints, checks and query indexes are included. Content version keys and attempts preserve historical context; learner progress keys by user/content/version.

Do not edit a published content row in place: insert a new version and retain prior references. The bootstrap does not seed `content.js` into the database; a reviewed content import pipeline and initial seed migration remain to be built. RLS treats `verified` as a content status, and no UI currently performs this review/publish workflow.

## Local development and deployment

```powershell
npm install
Copy-Item .env.example .env.local
# Fill Supabase project URL/public anon key only if cloud auth is configured.
npm run dev
npm test
npm run build
npm run preview
```

For deployment, build with `npm run build`, serve `dist/` from a static HTTPS host, set the public Vite configuration in the hosting build environment, and configure matching Supabase redirect allowlists. Apply migrations through a reviewed staging-to-production workflow. Keep provider/service keys only in provider secret storage. Add CSP/reporting, HTTPS/HSTS, backup/restore drills, monitoring and incident response at the hosting/provider layer; this repository does not yet configure them. There is no backend server or payment webhook endpoint in this MVP.

The SQL file is a first forward migration. Reversal after user data exists is not automatically safe; use a reviewed backup/restore or a separately written data-preserving rollback. Never drop user tables as an unreviewed deployment rollback.

## Test report and limits

### Passed in this workspace

- `npm test`: **21 passed**. Covers seed content, grading, recommendations, UI route render/exercise flow, local account switching, auth-controller unit behavior, mocked cloud repository behavior and static SQL invariants. Provider/controller and repository mock tests are unit tests only; they are not integration evidence.
- `npm run test:browser`: **passed in installed headless Chrome** with zero runtime errors, zero HTTP errors and zero axe WCAG 2.1 A/AA violations on audited desktop, lesson and mobile pages. It exercised all 15 shell routes, first A2 lesson (10 submitted answers), transfer practice, daily checklist, listening, reading, speaking self-review, writing review, vocabulary keyboard action, placement assessment, settings save, reload persistence, mobile navigation, and horizontal-overflow checks at 320, 375, 390, 768, 1024 and 1440 px. No microphone/audio-device or real-provider auth test is implied.
- `npm run build`: passed.
- `npm audit --omit=dev`: zero reported vulnerabilities.

### Failed / found and fixed

- Initial live-browser run found the lesson-start CTA inaccessible because a new lesson immediately rendered a question. Lesson state now distinguishes “not started” from an active run; regression test completes the lesson.
- Initial axe scans found low-contrast sidebar/footer text, a mismatched brand accessible name, and unlabeled daily/listening/speaking/settings controls. Colors, semantics and labels were fixed; the subsequent audited run reported zero violations.
- Initial mobile run found stale `aria-expanded` after navigation; it now resets with the drawer. Browser requested a missing favicon (404); an SVG favicon was added. Subsequent browser suite passed.

### Unverified integrations / remaining launch blockers

- **Not completed:** `npm run test:staging` (stopped at Auth admin user creation with `Invalid API key`; no fixtures were created); live Auth signup/verification-email receipt/password recovery/OAuth; actual RLS with two real accounts; cloud sync/conflict/persistence against Supabase; real-browser auth session persistence. The staging migration and schema/RLS metadata checks passed. The CA certificate is configured locally and strict TLS verification succeeded.
- Manual screen-reader and keyboard-only checks, security review of inline handlers/`innerHTML` and deployment CSP, production configuration/secret handling, account deletion and cloud data export, retention/privacy/legal review, rate limits/monitoring/backup restore are still launch blockers or prelaunch review items.
- Browser automation used the actual local Vite app in offline mode, not a staging database. Passing unit, SQL-text and local-browser checks must not be presented as live Supabase validation.

## Security/privacy checklist

- [x] Password handling delegated to Supabase Auth; no password is stored by this app.
- [x] No service-role/API/payment/AI secret is bundled.
- [x] RLS migration enables row policies; private learner data policies compare to `auth.uid()`.
- [x] Client cannot assign roles; answer keys are not in public question rows in the SQL model.
- [x] Dynamic text output uses escaping/textContent in the implemented views; provider error text is rendered as text.
- [ ] Apply migration and run `npm run test:staging` against an owned disposable Supabase staging project; test signup/verification/reset/OAuth and browser-auth session lifecycle.
- [ ] Replace inline event handlers/`innerHTML` and set a restrictive CSP; perform XSS/dependency review.
- [ ] Add account deletion, personal-data export from cloud, consent settings, privacy notice and retention schedule.
- [ ] Add server-side rate limits/quotas, error monitoring, audit review, backup/restore, and secure file pipeline.
- [ ] Perform GDPR/legal review; no compliance claim is made.

## Services and costs

| Service | Use now | Cost status |
|---|---|---|
| Node.js / Vite | Build/dev only | Open source; no service fee. |
| Supabase | Optional Auth/Postgres cloud integration | Not configured. A free tier may be suitable for evaluation, but production pricing/limits vary by plan, region and usage; check [current pricing](https://supabase.com/pricing). No cost is incurred by the offline mode. |
| Google OAuth | Optional via Supabase | Disabled by default; requires provider configuration and applicable Google terms. |
| AI provider | None | No AI API calls or keys. Future costs depend on model, token volume and quota design. |
| Payment gateway | None | No processor selected/integrated. Select a provider only after Egypt availability, settlement, fees, tax and compliance review. |
