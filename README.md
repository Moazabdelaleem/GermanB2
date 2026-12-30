# Deutsch B2 Hub

An A2→B2 German-learning product foundation. The existing learning experience remains available in local mode. Optional Supabase-backed authentication and learning-history sync activate only when a project URL and public anon key are configured. This is not an official CEFR assessment or certification.

## Run locally

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open the localhost URL printed by Vite (normally `http://localhost:5173`). With the example placeholder values unchanged, the app explicitly runs in local-only mode. To use real accounts/cloud sync, set project values in `.env.local`, apply the migration, and configure provider redirects/email as described in [ARCHITECTURE.md](<ARCHITECTURE.md>).

## Verification commands

```powershell
npm test
npm run test:browser
npm run build
```

`npm run test:staging` is a separate **real-provider** test (no mocks); it requires staging-only Supabase API keys, a PostgreSQL connection URI and an explicit staging ownership confirmation. Copy `staging.env.example` to `.env.staging.local`, fill it with staging-only values, and review [ARCHITECTURE.md](<ARCHITECTURE.md>) before running. The check was not executed against a provider here because no staging configuration is present. Never set service-role/database credentials in `VITE_*` variables or commit them.

## Current scope

- Preserves the responsive learning app, content library, lesson flow, grammar, vocabulary, reading/listening, writing/speaking prompts, daily plan, mistake journal and import/export.
- Adds a shared grading/recommendation domain module, immutable local exercise attempts, lesson resume, explicit lesson/progress pages, and real activity-history views.
- Adds Supabase Auth integration scaffolding for registration, email verification, login, persistent provider session, reset/update password, logout and optional Google OAuth. No live staging provider is configured or verified yet.
- Adds authenticated cloud-sync scaffolding for exercise attempts and lesson progress. The app keeps a local fallback if cloud is unavailable; mock/unit tests are not live-provider evidence.
- Adds relational migrations and RLS policies for learner data, versioned content, admin, answer keys, subscription and audit foundations.
- Keeps costs/features honest: no AI service, payment gateway, email delivery provider, monitoring, real admin CMS, or official assessment is configured.

## Phase 2 readiness

- **Passed locally:** `npm test` (21 tests), `npm run test:browser` (headless Chrome, full first-lesson and activity regressions, six viewport widths, axe WCAG 2.1 A/AA: zero violations), `npm run build`, and `npm audit` (zero reported vulnerabilities).
- **Found and fixed:** unreachable lesson start, stale mobile-menu `aria-expanded`, contrast/accessible-name/control-label issues, and missing favicon. See the test report in [ARCHITECTURE.md](<ARCHITECTURE.md>).
- **Zero-cloud-cost next step:** the Supabase CLI is now installed and configured; starting the local Supabase services still requires Docker. Local integration tests do not certify a hosted project. The setup, license caveat and commands are in [ARCHITECTURE.md](<ARCHITECTURE.md>). Full hosted Auth/RLS/sync validation remains unverified.
- **Partially verified, still unverified:** the user identifies one project as staging and another as production. Staging Auth health returned HTTP 200; the migration was applied and a subsequent CLI dry run reported the database up to date. The live harness then failed on Node/PostgreSQL TLS validation (`self-signed certificate in certificate chain`) before creating any fixtures. The harness now supports an optional local CA PEM path while keeping certificate verification enabled. Auth/RLS/sync behavior remains unverified.
- **Still required before public launch:** provide the staging database CA PEM if required, pass `npm run test:staging`, verify real email/reset/OAuth flows, conduct manual keyboard/screen-reader and security review, configure operational monitoring/backups, and complete privacy/retention/account-deletion work.

Read [ARCHITECTURE.md](<ARCHITECTURE.md>) for the initial audit, setup, schema, RLS model, launch blockers, security concerns and complete pass/fail/unverified ledger. The local browser tests are not evidence of live Supabase integration.
