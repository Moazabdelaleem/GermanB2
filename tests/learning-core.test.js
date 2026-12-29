import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = {};
await import('../learning-core.js');
const core = globalThis.window.HUB_LEARNING_CORE;

test('typed grading accepts punctuation/case variation and explicit alternatives', () => {
  const q = { type: 'translate', answer: ['Ich komme heute.'], explanation: 'Verb is in position two.' };
  assert.equal(core.gradeQuestion(q, 'ich komme heute!').correct, true);
  q.acceptedAnswers = ['Ich komme heute.', 'Heute komme ich.'];
  assert.equal(core.gradeQuestion(q, 'Heute komme ich').correct, true);
});

test('objective grading distinguishes false, missing-key and ambiguous items', () => {
  assert.equal(core.gradeQuestion({ type: 'mcq', answer: 2, explanation: 'x' }, 1).correct, false);
  assert.equal(core.gradeQuestion({ type: 'fill', explanation: 'x' }, 'a').status, 'needs-review');
  assert.equal(core.gradeQuestion({ type: 'mcq', answer: 0, explanation: 'x', ambiguous: true }, 0).correct, null);
});

test('recommendation uses repeat mistakes and prerequisites, not randomness', () => {
  const lessons = [
    { id: 'one', status: 'published', prerequisites: [] },
    { id: 'two', status: 'published', prerequisites: ['one'] }
  ];
  assert.equal(core.recommendNext({ lessons }).lesson.id, 'one');
  const result = core.recommendNext({ lessons, mistakes: [{ lessonId: 'two', count: 4, status: 'needs-review' }] });
  assert.equal(result.lesson.id, 'two');
  assert.equal(result.type, 'remediation');
});

test('practice analytics use only actual skill attempts', () => {
  const result = core.practiceAccuracy([{ skill: 'Lesen', correct: true }, { skill: 'Lesen', correct: false }, { skill: 'Hören', correct: true }], 'Lesen');
  assert.deepEqual(result, { attempted: 2, correct: 1, accuracy: 50 });
  assert.equal(core.practiceAccuracy([], 'Sprechen').accuracy, null);
});

test('attempt factory retains an immutable historical response shape', () => {
  const row = core.makeAttempt({ question: { id: 'q1', lessonId: 'l1', skill: 'Grammatik' }, learnerAnswer: 'ich gehe', result: { status: 'correct', correct: true }, now: new Date('2026-01-01T00:00:00Z') });
  assert.equal(row.questionId, 'q1');
  assert.equal(row.lessonId, 'l1');
  assert.equal(row.learnerAnswer, 'ich gehe');
  assert.equal(row.correct, true);
  assert.equal(row.occurredAt, '2026-01-01T00:00:00.000Z');
});
