import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/202612290001_platform_foundation.sql', import.meta.url), 'utf8');

test('all application tables are RLS-enabled and learner ownership is policy-scoped', () => {
  assert.match(migration, /enable row level security/);
  assert.match(migration, /create policy attempts_insert_self[\s\S]*?with check\(user_id=\(select auth\.uid\(\)\)\)/);
  assert.match(migration, /create policy progress_self[\s\S]*?using\(user_id=\(select auth\.uid\(\)\)\)/);
  assert.match(migration, /create policy mistakes_self[\s\S]*?using\(user_id=\(select auth\.uid\(\)\)\)/);
});

test('clients cannot grant roles or read correct answer keys', () => {
  assert.match(migration, /revoke insert, update, delete on public\.user_roles from anon, authenticated/);
  assert.match(migration, /create table if not exists public\.question_answer_keys/);
  assert.match(migration, /create policy answer_keys_admin_all[\s\S]*?public\.is_platform_admin\(\)/);
  assert.doesNotMatch(migration, /create policy answer_keys_public/);
  assert.match(migration, /revoke all on public\.question_answer_keys from anon/);
});

test('exercise attempts are immutable to clients and subscription writes are server-only', () => {
  assert.match(migration, /create policy attempts_insert_self/);
  assert.match(migration, /create policy attempts_read_self/);
  assert.doesNotMatch(migration, /create policy attempts_update/);
  assert.match(migration, /revoke update, delete on public\.exercise_attempts from anon, authenticated/);
  assert.match(migration, /revoke insert, update, delete on public\.subscriptions, public\.payment_transactions from anon, authenticated/);
});
