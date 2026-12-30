# Production launch plan

This plan is for completing the launch work without adding MVP product features unless a security, privacy, or compliance gate below proves one is required. **Production has not been migrated or integration-tested.** The staging project `yqdupzepupvlgvxhcbxx` passed `npm run test:staging`; the confirmed production project is `mppzqecgclcerqogmnwr`.

## Phase 0 — Set the release scope and owners

- [ ] Name an owner for deployment/database, Auth/email, security/privacy, accessibility, and incident response. One person may own multiple areas.
- [ ] Confirm the production project reference in the Supabase dashboard is `mppzqecgclcerqogmnwr`; stop if the dashboard, hosting settings, or CLI target disagree.
- [ ] Freeze the release candidate commit and record its hash. Keep the staging and production environments separate.
- [ ] Decide whether OAuth is offered at launch. If not, disable or remove the visible OAuth entry point and document that it is unavailable.
- [ ] Decide whether the current browser SDK session persistence in `localStorage` is acceptable for this MVP's threat model. The current app is not an HttpOnly-cookie BFF.
- [ ] Set a change window, rollback owner, and communication/support contact.

**Gate:** project identity, scope, owners, release commit, and rollback owner are recorded. No production command is run before this gate.

## Phase 1 — Prepare production configuration safely

- **Selected host:** Vercel, using the official GitHub integration and the repository's `vercel.json`. Vercel account connection, project/domain creation, environment-variable entry, and Supabase redirect configuration require the project owner's account access and have not yet been performed.
- [ ] Confirm the production URL and publishable/anon key belong to the production project. Use only public client values in `VITE_*` variables.
- [ ] Put provider secrets only in Supabase/hosting secret storage. Never put a secret/service-role key in the browser bundle, `VITE_*`, source control, or chat.
- [ ] In Vercel, create a project from GitHub repository `Moazabdelaleem/GermanB2`, root directory `/`, framework `Vite`, build command `npm run build`, and output directory `dist` (also declared in `vercel.json`).
- [ ] Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel **Production** environment only. They must be the confirmed production URL and publishable/anon key. Do not set production credentials for Preview deployments; do not copy any secret/service-role/database credential.
- [ ] Keep `VITE_GOOGLE_OAUTH_ENABLED=false` until the Google provider and redirects are configured and tested. Then enable it only for Production. The Google client secret belongs in Supabase Auth provider settings, never Vercel `VITE_*` variables.
- [ ] After Vercel assigns the final production HTTPS origin, configure `VITE_APP_URL`, Supabase Auth Site URL, and the exact redirect allowlist for that origin; remove localhost and obsolete preview URLs when no longer needed.
- [ ] In Supabase Auth → URL Configuration, set the exact production Site URL and allow only the production sign-in/reset return URLs. In Auth → Providers → Google, configure the provider callback shown by Supabase in Google Cloud; do not guess the callback URL.
- [ ] Configure DNS and HTTPS, then verify the deployed origin and redirect behavior. Add HSTS and a suitable CSP after checking the app's current inline-handler/`innerHTML` usage.
- [ ] Confirm production build-time environment values without printing secrets. Inspect the built bundle for accidental secret-key material.

**Gate:** production host serves the intended release over HTTPS, redirects stay on approved domains, and no server credential appears in the built client bundle.

## Phase 2 — Back up and preflight the production database

- [ ] Inspect production migration history, schema, and existing data using read-only queries first. Do not assume the project is empty.
- [ ] Take a provider backup or logical dump before migration. Confirm the backup is usable; record the recovery point and who can restore it.
- [ ] Review the exact migration file `supabase/migrations/202612290001_platform_foundation.sql` against the staging evidence and current production schema.
- [ ] Link the CLI only to the verified production ref and run a dry run. Verify the target host/ref and confirm the dry run lists only the reviewed migration.
- [ ] If the schema/history differs from staging, or a destructive change is proposed, stop and review the difference before proceeding.

**Gate:** backup/recovery is ready, the target is unambiguously production, and the dry run contains only approved work. Obtain explicit go-ahead for the production migration.

## Phase 3 — Apply and verify the production migration

- [ ] Apply the reviewed migration through the Supabase CLI migration ledger during the change window. Do **not** run `supabase db reset` or `npm run test:staging` against production.
- [ ] Run a follow-up dry run and confirm no migrations remain pending.
- [ ] Use read-only SQL/provider checks to verify expected application tables, RLS enabled on all protected tables, required policies/grants, and that public/anonymous access cannot read answer keys or private learner records.
- [ ] Verify existing production rows and core public lesson/content reads remain intact.

**Gate:** migration is recorded, schema/RLS checks match staging, existing data is intact, and no production test fixture was created.

## Phase 4 — Deploy and smoke-test the production app

- [ ] Deploy the frozen release commit with the production URL and publishable/anon key only.
- [ ] Verify the landing route, primary lesson flow, content reads, navigation, and expected error states on the production origin.
- [ ] Verify one non-destructive Auth health/API request and inspect browser/network logs for 4xx/5xx, mixed content, bad redirects, and missing assets.
- [ ] Verify that source maps and build artifacts do not expose secrets; restrict source maps if they contain sensitive implementation details.

**Gate:** core read-only product flows work from the production domain; no service secret is present in client assets; no unexplained errors remain.

## Phase 5 — Complete real Auth workflows

- [ ] Configure the production email sender/domain and verify sender identity and deliverability settings (SPF/DKIM/DMARC where applicable).
- [ ] Using a dedicated controlled mailbox/account, test signup, verification email receipt, link expiry/reuse, resend, and the correct post-verification redirect.
- [ ] Test password-reset email receipt, link expiry/reuse, password update, sign-out, and sign-in with the new password.
- [ ] Test session refresh, reload persistence, sign-out, and recovery from expired/invalid sessions in a real browser.
- [ ] If OAuth is in scope, configure provider credentials and exact callbacks, then test success, denial/cancel, and callback errors. If not in scope, confirm the OAuth UI is not presented as available.
- [ ] Clean up controlled test accounts only after confirming no production user data is involved; record what was created and removed.

**Gate:** every advertised Auth option has a successful end-to-end path and failure-state check. Email/OAuth are not marked passed based only on mocked tests.

## Phase 6 — Verify security, RLS, and data boundaries

- [ ] Re-run `npm run test:staging` only against staging from the release commit; do not point that fixture-creating harness at production.
- [ ] In production, verify schema/RLS/policy metadata with read-only checks. If behavioral production checks are required, use explicitly approved controlled accounts and minimal test data with a written cleanup plan; never run the staging harness there.
- [ ] Confirm the client cannot read answer keys, another learner's profiles/progress/attempts, or grant roles. Use staging behavioral results plus production schema verification unless a production canary is explicitly approved.
- [ ] Review inline event handlers, `innerHTML`, URL handling, authentication redirects, and CSP. Fix any exploitable issue before launch; start CSP in report-only mode if enforcement would break existing content.
- [ ] Recheck dependency advisories with `npm audit`; check rate limits, Auth abuse protection, and logs for accidental personal data or secrets.
- [ ] Record the decision on client-side `localStorage` session persistence. If it is unacceptable, treat a BFF/HttpOnly-cookie migration as a separate architecture change and do not silently ship the current model.

**Gate:** no unresolved critical/high security finding; RLS and secret boundaries are verified; the session-storage threat model is explicitly accepted or addressed.

## Phase 7 — Accessibility and usability sign-off

- [ ] Run `npm run test:browser` on the release commit and retain the output (current baseline: six viewport widths and zero Axe findings).
- [ ] Perform keyboard-only checks for navigation, dialogs, forms, lesson/activity flows, error recovery, and focus order/visibility.
- [ ] Perform screen-reader checks on at least one desktop screen reader and a mobile screen reader if mobile launch is supported. Confirm names, roles, state changes, errors, and dynamic content announcements.
- [ ] Check text zoom/reflow, contrast, reduced motion, touch targets, and small-screen overflow on the deployed preview/production origin.
- [ ] Record issues, severity, owner, and retest evidence. Automated Axe success does not replace manual review.

**Gate:** no blocking accessibility issue; remaining findings have an owner and an agreed disposition.

## Phase 8 — Privacy, retention, and user-data operations

- [ ] Inventory the data stored in Supabase, including profiles, progress, attempts, mistakes, assessment results, and any submitted answers/transcripts.
- [ ] Publish a privacy notice explaining purpose, retention, processors, deletion, and contact/support route; confirm consent requirements for the launch regions.
- [ ] Decide and document retention periods. Verify account deletion and export behavior; if either is required but absent, implement it before launch rather than treating documentation alone as completion.
- [ ] Confirm database region, processor agreements, and access controls match the intended audience and legal obligations.

**Gate:** a privacy/data owner signs off on the data inventory, user disclosures, retention, and deletion/export obligations.

## Phase 9 — Operations, recovery, and incident readiness

- [ ] Configure uptime and application/API error monitoring, alert routing, and a way to distinguish client, Auth, and database failures.
- [ ] Set rate limits/abuse controls and cost alerts appropriate to the expected launch traffic.
- [ ] Perform a backup restore drill into a safe non-production project and record recovery time and data-loss window.
- [ ] Write an incident runbook: disable signup or a provider if needed, rotate compromised credentials, notify users, preserve logs, and restore service.
- [ ] Document migration rollback as a reviewed forward fix or backup/restore. Do not improvise destructive rollback SQL against user data.

**Gate:** alerts reach an owner, backup restoration has been demonstrated, and the rollback/incident plan is usable.

## Phase 10 — Go/no-go and staged rollout

- [ ] On the exact release commit, run `npm test`, `npm run test:browser`, `npm run build`, `npm audit`, and the staging `npm run test:staging` suite.
- [ ] Confirm Phases 0–9 gates are signed off; list any accepted residual risks with owner and review date.
- [ ] Deploy to a limited audience first, monitor Auth/API errors and database health, and expand only after the agreed observation window.
- [ ] Record release commit, migration id, evidence links, decision owner, date, and rollback decision.

**Go-live rule:** no production release while a phase gate is failed or an unowned critical/high issue remains.

## Phase 11 — First week after launch

- [ ] Review error, Auth, performance, cost, and abuse signals daily during the initial rollout.
- [ ] Confirm backups continue and alerts reach the right owner; sample support and account-deletion requests.
- [ ] Review user feedback and security/privacy reports; prioritize fixes without expanding scope unless a launch blocker requires it.
- [ ] Re-run the launch checklist after any schema, Auth provider, hosting, or security-policy change.

## Non-negotiable safety rules

- Never put service-role/secret keys or database passwords in `VITE_*`, source control, or chat.
- Never run `npm run test:staging` against production; it creates temporary confirmed users and content.
- Never run `supabase db reset` or destructive SQL against a hosted project.
- Confirm project ref/host before every production database command; keep production and staging credentials separate.
- A staging pass is strong evidence for the migration and app behavior, not proof of production configuration, email delivery, OAuth, or operations.
