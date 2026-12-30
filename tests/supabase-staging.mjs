import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createCloudRepository } from '../src/cloud-repository.js';

if (existsSync('.env.staging.local')) process.loadEnvFile('.env.staging.local');

const required = ['SUPABASE_STAGING_URL','SUPABASE_STAGING_ANON_KEY','SUPABASE_STAGING_SERVICE_ROLE_KEY','SUPABASE_STAGING_DATABASE_URL'];
const missing = required.filter(name => !process.env[name]);
if (missing.length || process.env.SUPABASE_STAGING_CONFIRM !== 'I_OWN_THIS_STAGING_PROJECT') {
  console.error('UNVERIFIED: live staging checks were not run. Set the four staging-only variables and SUPABASE_STAGING_CONFIRM=I_OWN_THIS_STAGING_PROJECT. Never use production or put service-role/database credentials in VITE_* variables.');
  if (missing.length) console.error(`Missing variable names: ${missing.join(', ')}`);
  if (process.env.SUPABASE_STAGING_CONFIRM !== 'I_OWN_THIS_STAGING_PROJECT') console.error('Missing explicit staging ownership confirmation.');
  process.exit(2);
}

const url = new URL(process.env.SUPABASE_STAGING_URL);
assert.ok(url.protocol === 'https:' || ['localhost','127.0.0.1'].includes(url.hostname), 'staging API must use HTTPS except for local Supabase');
assert.notEqual(process.env.SUPABASE_STAGING_SERVICE_ROLE_KEY, process.env.SUPABASE_STAGING_ANON_KEY, 'service-role and public keys must be distinct');

const appTables = ['user_profiles','user_preferences','user_roles','lessons','lesson_sections','questions','question_options','question_answer_keys','vocabulary','learning_resources','lesson_resources','subscriptions','payment_transactions','learning_sessions','user_progress','exercise_attempts','mistake_history','flashcard_progress','assessments','assessment_results','achievements','user_achievements','notifications','admin_audit_logs'];
const admin = createClient(url.toString(), process.env.SUPABASE_STAGING_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const databaseUrl = new URL(process.env.SUPABASE_STAGING_DATABASE_URL);
const localDatabase = ['localhost','127.0.0.1'].includes(databaseUrl.hostname);
const caPath = process.env.SUPABASE_STAGING_DATABASE_CA_CERT_PATH?.trim();
const caFile = caPath ? resolve(caPath) : null;
if (caFile && !existsSync(caFile)) {
  console.error('UNVERIFIED: the staging database CA certificate file was not found.');
  process.exit(2);
}
const db = new Client({
  connectionString: process.env.SUPABASE_STAGING_DATABASE_URL,
  ssl: localDatabase ? false : {
    rejectUnauthorized: true,
    ...(caFile ? { ca: readFileSync(caFile, 'utf8') } : {})
  },
  connectionTimeoutMillis: 10000
});
const createdUsers = [];
let questionId;
let failures = 0;
const pass = label => console.log(`[PASS] ${label}`);
const check = (condition, label) => { try { assert.ok(condition, label); pass(label); } catch (error) { failures++; console.error(`[FAIL] ${label}: ${error.message}`); } };

async function createConfirmedUser() {
  const suffix = randomUUID();
  const email = `hub-staging-${suffix}@example.test`;
  const password = `Aa1!${randomUUID()}z`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: 'Staging learner' } });
  if (error || !data.user) throw new Error(`Could not create disposable staging user: ${error?.message || 'missing user'}`);
  createdUsers.push(data.user.id);
  const client = createClient(url.toString(), process.env.SUPABASE_STAGING_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.user) throw new Error(`Staging sign-in failed: ${signedIn.error?.message || 'missing user'}`);
  return { client, id: data.user.id, email, password };
}

try {
  await db.connect();
  const catalog = await db.query(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname=any($1::text[])`, [appTables]);
  const byName = new Map(catalog.rows.map(row => [row.relname, row]));
  check(appTables.every(name => byName.has(name)), 'all 24 application tables exist after migration');
  check(appTables.every(name => byName.get(name)?.relrowsecurity === true), 'RLS is enabled on every application table');
  if (!appTables.every(name => byName.has(name) && byName.get(name).relrowsecurity === true)) throw new Error('Migration schema/RLS precondition failed; user and API fixtures were not created.');
  const policies = await db.query(`select count(*)::int as count from pg_policies where schemaname='public' and tablename=any($1::text[])`, [appTables]);
  check(policies.rows[0].count >= 25, 'expected policy set exists on application tables');
  const grantCheck = await db.query(`select has_table_privilege('anon','public.question_answer_keys','select') as anon_can_read_keys, has_table_privilege('authenticated','public.exercise_attempts','insert') as learner_can_insert_attempts`);
  check(grantCheck.rows[0].learner_can_insert_attempts === true, 'authenticated role has the required attempt insert grant');
  check(grantCheck.rows[0].anon_can_read_keys === false, 'anonymous role has no direct answer-key table grant');

  const [a, b] = await Promise.all([createConfirmedUser(), createConfirmedUser()]);
  const profileA = await a.client.from('user_profiles').select('user_id').eq('user_id', a.id);
  check(!profileA.error && profileA.data?.length === 1, 'auth trigger provisions a private profile for learner A');
  const crossProfile = await b.client.from('user_profiles').select('user_id').eq('user_id', a.id);
  check(!crossProfile.error && crossProfile.data?.length === 0, 'learner B cannot read learner A profile');
  const rolesA = await b.client.from('user_roles').select('role').eq('user_id', a.id);
  check(!rolesA.error && rolesA.data?.length === 0, 'learner B cannot read learner A roles');

  const contentKey = `staging-${randomUUID()}`;
  const attemptId = `staging-${randomUUID()}`;
  const repositoryA = createCloudRepository(a.client);
  const firstSync = await repositoryA.syncSnapshot({
    attempts: [{ clientAttemptId: attemptId, questionId: `question-${randomUUID()}`, lessonId: null, skill: 'Grammatik', learnerAnswer: 'Provider-backed answer', correct: true, status: 'correct' }],
    progress: { [contentKey]: { status: 'in_progress', score: 40, version: 1 } }
  });
  check(firstSync.attempts.some(row => row.client_attempt_id === attemptId), 'first authenticated cloud sync writes and reads an attempt');
  const progressA = await a.client.from('user_progress').select('content_key,completion_status,best_score').eq('content_key', contentKey);
  check(!progressA.error && progressA.data?.length === 1, 'learner A progress persists in Postgres');

  const spoof = await a.client.from('user_progress').upsert({ user_id: b.id, content_key: `spoof-${randomUUID()}`, lesson_version: 1, completion_status: 'completed', best_score: 100 }, { onConflict: 'user_id,content_key,lesson_version' }).select();
  check(Boolean(spoof.error) || spoof.data?.length === 0, 'RLS rejects learner A spoofing learner B user_id');
  const hiddenProgress = await b.client.from('user_progress').select('content_key').eq('content_key', contentKey);
  check(!hiddenProgress.error && hiddenProgress.data?.length === 0, 'learner B cannot read learner A progress');
  const hiddenAttempt = await b.client.from('exercise_attempts').select('client_attempt_id').eq('client_attempt_id', attemptId);
  check(!hiddenAttempt.error && hiddenAttempt.data?.length === 0, 'learner B cannot read learner A attempts');

  const escalation = await a.client.from('user_roles').insert({ user_id: a.id, role: 'admin' });
  check(Boolean(escalation.error), 'learner cannot grant self an admin role');

  const answerQuestion = await admin.from('questions').insert({ version: 1, content_key: `staging-question-${randomUUID()}`, skill: 'Grammatik', question_type: 'mcq', prompt: 'Staging-only RLS test', explanation: 'Disposable test row', difficulty: 'easy', topic: 'staging', status: 'published', verification_status: 'verified' }).select('id').single();
  if (answerQuestion.error || !answerQuestion.data?.id) throw new Error(`Could not create disposable content row: ${answerQuestion.error?.message || 'missing id'}`);
  questionId = answerQuestion.data.id;
  const seedKey = await admin.from('question_answer_keys').insert({ question_id: questionId, question_version: 1, correct_answer: 'answer', accepted_answers: [], rationale: 'Disposable private-key test' });
  if (seedKey.error) throw new Error(`Could not seed disposable answer key: ${seedKey.error.message}`);
  const visibleQuestion = await a.client.from('questions').select('id,prompt').eq('id', questionId);
  check(!visibleQuestion.error && visibleQuestion.data?.length === 1, 'published verified question is readable by an authenticated learner');
  const hiddenKey = await a.client.from('question_answer_keys').select('question_id,correct_answer').eq('question_id', questionId);
  check(Boolean(hiddenKey.error) || hiddenKey.data?.length === 0, 'learner cannot read a seeded private answer key');
  const exposedKey = await admin.from('question_answer_keys').select('correct_answer').eq('question_id', questionId).single();
  check(!exposedKey.error && exposedKey.data?.correct_answer === 'answer', 'staging service role can verify the private test fixture');

  const completed = await repositoryA.syncSnapshot({ attempts: [], progress: { [contentKey]: { status: 'completed', score: 82, version: 1, completedAt: new Date().toISOString() } } }, { pullRemote: false });
  const staleUpdate = await repositoryA.syncSnapshot({ attempts: [], progress: { [contentKey]: { status: 'in_progress', score: 12, version: 1 } } }, { pullRemote: false });
  const finalA = await a.client.from('user_progress').select('completion_status,best_score').eq('content_key', contentKey).single();
  check(!completed.attempts.length && !staleUpdate.attempts.length && !finalA.error && finalA.data.completion_status === 'completed' && Number(finalA.data.best_score) === 82, 'conflicting updates do not downgrade completion or best score');

  const repositoryB = createCloudRepository(b.client);
  await repositoryB.syncSnapshot({ attempts: [], progress: { [contentKey]: { status: 'in_progress', score: 31, version: 1 } } }, { pullRemote: false });
  const progressB = await b.client.from('user_progress').select('completion_status,best_score').eq('content_key', contentKey).single();
  check(!progressB.error && progressB.data.completion_status === 'in_progress' && Number(progressB.data.best_score) === 31, 'same content key remains isolated per learner');

  const updateAttempt = await a.client.from('exercise_attempts').update({ is_correct: false }).eq('client_attempt_id', attemptId).select('is_correct');
  const serviceAttempt = await admin.from('exercise_attempts').select('is_correct').eq('user_id', a.id).eq('client_attempt_id', attemptId).single();
  check((Boolean(updateAttempt.error) || updateAttempt.data?.length === 0) && !serviceAttempt.error && serviceAttempt.data.is_correct === true, 'client cannot mutate immutable exercise attempt');

  await a.client.auth.signOut();
  const nextPassword = `Bb2!${randomUUID()}x`;
  const login = await a.client.auth.signInWithPassword({ email: a.email, password: a.password });
  if (login.error) throw new Error(`Second sign-in failed: ${login.error.message}`);
  const changed = await a.client.auth.updateUser({ password: nextPassword });
  check(!changed.error && changed.data.user?.id === a.id, 'signed-in learner can update password through Supabase Auth');
  await a.client.auth.signOut();
  const relogin = await a.client.auth.signInWithPassword({ email: a.email, password: nextPassword });
  check(!relogin.error && relogin.data.user?.id === a.id, 'updated password works after sign-out and a new sign-in');
  await a.client.auth.signOut();
  const restore = await a.client.auth.signInWithPassword({ email: a.email, password: nextPassword });
  if (restore.error) throw new Error(`History persistence sign-in failed: ${restore.error.message}`);
  const freshRepository = createCloudRepository(a.client);
  const hydrated = await freshRepository.syncSnapshot({ attempts: [], progress: {} }, { pullRemote: true });
  check(hydrated.attempts.some(row => row.client_attempt_id === attemptId), 'attempt history is recoverable after a new authenticated session');
} catch (error) {
  failures++;
  console.error(`[FAIL] Staging integration run: ${error.message}`);
} finally {
  if (questionId) await admin.from('questions').delete().eq('id', questionId);
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  await db.end().catch(() => {});
}

if (failures) {
  console.error(`STAGING FAILED: ${failures} test(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('STAGING PASSED: real Supabase API, PostgreSQL schema/RLS, auth sessions, multiple-account isolation, sync conflict and persistence checks all passed.');
}
