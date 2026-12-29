const fail = error => {
  if (error) throw new Error(error.message || 'The learning data request failed.');
};

export function createCloudRepository(client) {
  async function fetchPages(table, columns, orderColumn, pageSize = 500, maxRows = 10000) {
    const result = [];
    for (let from = 0; from < maxRows; from += pageSize) {
      const { data, error } = await client.from(table).select(columns).order(orderColumn, { ascending: true }).range(from, from + pageSize - 1);
      fail(error);
      result.push(...(data || []));
      if (!data || data.length < pageSize) return result;
    }
    throw new Error(`The ${table} record limit was reached; contact support before syncing more history.`);
  }

  async function currentUserId() {
    const { data, error } = await client.auth.getUser();
    fail(error);
    if (!data.user) throw new Error('Sign in before syncing learning records.');
    return data.user.id;
  }

  async function syncSnapshot(snapshot, { pullRemote = true } = {}) {
    const userId = await currentUserId();
    const fresh = (snapshot.attempts || []).filter(x => x.clientAttemptId && !x.cloudSynced);
    let insertedCount = 0;
    if (fresh.length) {
      const { data, error } = await client.from('exercise_attempts').upsert(fresh.map(a => ({
        user_id: userId,
        client_attempt_id: a.clientAttemptId,
        question_key: a.questionId || 'unlinked',
        lesson_key: a.lessonId || null,
        skill: a.skill || 'Integrated',
        submitted_answer: a.learnerAnswer ?? null,
        is_correct: a.correct,
        grading_status: a.status || 'needs-review',
        time_spent_ms: a.durationMs
      })), { onConflict: 'user_id,client_attempt_id', ignoreDuplicates: true }).select('client_attempt_id');
      fail(error);
      insertedCount = (data || []).length;
    }
    const currentProgress = await client.from('user_progress').select('content_key,lesson_version,completion_status,best_score,completed_at').eq('user_id', userId).limit(1000);
    fail(currentProgress.error);
    const remoteByKey = new Map((currentProgress.data || []).map(x => [`${x.content_key}:${x.lesson_version}`, x]));
    const progressRows = Object.entries(snapshot.progress || {}).map(([contentKey, p]) => {
      const version = p.version || 1;
      const remote = remoteByKey.get(`${contentKey}:${version}`);
      const completed = p.status === 'completed' || remote?.completion_status === 'completed';
      const scores = [p.score, remote?.best_score].filter(x => x !== null && x !== undefined && Number.isFinite(Number(x))).map(Number);
      return {
      user_id: userId,
      content_key: contentKey,
      lesson_version: version,
      completion_status: completed ? 'completed' : (p.status || 'in_progress'),
      best_score: scores.length ? Math.max(...scores) : null,
      time_spent_seconds: p.timeSpentSeconds || 0,
      completed_at: p.completedAt || remote?.completed_at || null,
      updated_at: new Date().toISOString()
      };
    });
    if (progressRows.length) {
      const { error } = await client.from('user_progress').upsert(progressRows, { onConflict: 'user_id,content_key,lesson_version' });
      fail(error);
    }
    const syncedAttemptIds = fresh.map(a => a.clientAttemptId);
    if (!pullRemote) return { attempts: [], progress: [], uploadedAttempts: insertedCount, syncedAttemptIds };
    const [attempts, progress] = await Promise.all([
      fetchPages('exercise_attempts', 'client_attempt_id,question_key,lesson_key,skill,submitted_answer,is_correct,grading_status,time_spent_ms,created_at', 'created_at'),
      fetchPages('user_progress', 'content_key,lesson_version,completion_status,best_score,time_spent_seconds,completed_at,updated_at', 'updated_at', 500, 1000)
    ]);
    return { attempts, progress, uploadedAttempts: insertedCount, syncedAttemptIds };
  }

  async function updateProfile(changes) {
    const userId = await currentUserId();
    const safe = {};
    if (typeof changes.display_name === 'string') safe.display_name = changes.display_name.trim().slice(0, 80);
    if (typeof changes.current_level === 'string' && ['A2','B1','B2'].includes(changes.current_level)) safe.current_level = changes.current_level;
    if (typeof changes.target_level === 'string' && ['A2','B1','B2'].includes(changes.target_level)) safe.target_level = changes.target_level;
    const { data, error } = await client.from('user_profiles').update(safe).eq('user_id', userId).select().single();
    fail(error);
    return data;
  }

  return Object.freeze({ syncSnapshot, updateProfile });
}
