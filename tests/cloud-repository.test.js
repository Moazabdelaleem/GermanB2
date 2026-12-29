import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudRepository } from '../src/cloud-repository.js';

function clientFixture() {
  const data = { exercise_attempts: [], user_progress: [] };
  const userId = 'student-a';
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    from(table) {
      const q = { table, action: 'select', filters: {}, payload: null, offset: 0, end: 499 };
      q.select = () => q;
      q.eq = (k, v) => { q.filters[k] = v; return q; };
      q.order = () => q;
      q.range = (start, end) => { q.offset = start; q.end = end; return q; };
      q.limit = n => { q.end = n - 1; return q; };
      q.insert = payload => { q.action = 'insert'; q.payload = payload; return q; };
      q.upsert = (payload, options) => { q.action = 'upsert'; q.payload = payload; q.options = options; return q; };
      q.update = payload => { q.action = 'update'; q.payload = payload; return q; };
      q.single = () => q;
      q.then = (resolve, reject) => {
        try {
          let result;
          if (q.action === 'insert') {
            for (const row of q.payload) {
              if (row.user_id !== userId) throw new Error('row-level access rejected');
              if (!data[table].some(x => x.client_attempt_id === row.client_attempt_id)) data[table].push(row);
            }
            result = { data: null, error: null };
          } else if (q.action === 'upsert') {
            const inserted = [];
            for (const row of q.payload) {
              if (row.user_id !== userId) throw new Error('row-level access rejected');
              if (table === 'exercise_attempts') {
                if (!data[table].some(x => x.user_id === row.user_id && x.client_attempt_id === row.client_attempt_id)) {
                  data[table].push(row); inserted.push({ client_attempt_id: row.client_attempt_id });
                }
              } else {
                const i = data[table].findIndex(x => x.user_id === row.user_id && x.content_key === row.content_key && x.lesson_version === row.lesson_version);
                if (i < 0) data[table].push(row); else data[table][i] = { ...data[table][i], ...row };
              }
            }
            result = { data: q.table === 'exercise_attempts' && q.options?.ignoreDuplicates ? inserted : null, error: null };
          } else {
            let rows = [...(data[table] || [])];
            for (const [k, v] of Object.entries(q.filters)) rows = rows.filter(r => r[k] === v);
            result = { data: rows.slice(q.offset, q.end + 1), error: null };
          }
          return Promise.resolve(result).then(resolve, reject);
        } catch (error) { return Promise.resolve({ data: null, error }).then(resolve, reject); }
      };
      return q;
    }
  };
  return { client, data, userId };
}

test('cloud sync scopes writes to authenticated user and is idempotent', async () => {
  const { client, data, userId } = clientFixture();
  const repository = createCloudRepository(client);
  const payload = {
    attempts: [{ clientAttemptId: 'attempt-1', questionId: 'q-1', lessonId: 'l-1', skill: 'Grammatik', learnerAnswer: 'answer', correct: false, status: 'incorrect' }],
    progress: { 'l-1': { status: 'completed', score: 80, version: 1, completedAt: '2026-01-01T00:00:00Z' } }
  };
  const first = await repository.syncSnapshot(payload);
  const second = await repository.syncSnapshot(payload);
  assert.equal(first.uploadedAttempts, 1);
  assert.equal(second.uploadedAttempts, 0);
  assert.equal(data.exercise_attempts.length, 1);
  assert.equal(data.exercise_attempts[0].user_id, userId);
  assert.equal(data.exercise_attempts[0].is_correct, false);
  assert.equal(data.user_progress[0].completion_status, 'completed');
});

test('cloud sync does not downgrade a completed remote lesson', async () => {
  const { client, data, userId } = clientFixture();
  data.user_progress.push({ user_id: userId, content_key: 'l-1', lesson_version: 1, completion_status: 'completed', best_score: 85, completed_at: '2026-02-01T00:00:00Z' });
  const repository = createCloudRepository(client);
  await repository.syncSnapshot({ attempts: [], progress: { 'l-1': { status: 'in_progress', version: 1, score: 20 } } });
  assert.equal(data.user_progress[0].completion_status, 'completed');
  assert.equal(data.user_progress[0].best_score, 85);
});

test('empty progress scores remain null instead of becoming zero', async () => {
  const { client, data, userId } = clientFixture();
  const repository = createCloudRepository(client);
  await repository.syncSnapshot({ attempts: [], progress: { 'l-empty': { status: 'in_progress', version: 1, score: null } } });
  assert.equal(data.user_progress.find(row => row.user_id === userId).best_score, null);
});
