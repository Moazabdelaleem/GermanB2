import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = {};
await import('../content.js');
const c = globalThis.window.HUB_CONTENT;

test('starter repository has ten A2 lessons and 100 questions', () => {
  assert.equal(c.lessons.length, 10);
  assert.equal(c.questions.length, 100);
  assert.equal(c.lessons.filter(x => x.stage === 'A2').length, 10);
});

test('each question has an answer key, explanation, category and lesson', () => {
  for (const q of c.questions) {
    assert.ok(q.answer !== undefined && q.answer !== null, q.id);
    assert.ok(q.explanation?.trim(), q.id);
    assert.ok(q.lessonId && q.skill && q.topic && q.difficulty, q.id);
    assert.ok(c.lessons.some(l => l.id === q.lessonId), q.id);
  }
});

test('question formats and lesson question counts are balanced', () => {
  const counts = new Map();
  for (const q of c.questions) counts.set(q.lessonId, (counts.get(q.lessonId) || 0) + 1);
  assert.equal(counts.size, 10);
  for (const n of counts.values()) assert.equal(n, 10);
  for (const kind of ['mcq', 'fill', 'reorder', 'translate']) assert.ok(c.questions.some(q => q.type === kind), kind);
});

test('first lesson covers the requested weil word-order examples', () => {
  const lesson = c.lessons.find(l => l.id === 'a2-weil');
  assert.ok(lesson);
  assert.ok(lesson.examples.some(([de]) => de.includes('weil ich in Deutschland arbeiten möchte')));
  assert.ok(c.questions.filter(q => q.lessonId === lesson.id).length >= 10);
});

test('skill content and resource records are non-empty and explicitly sourced', () => {
  assert.ok(c.listening.length && c.speaking.length && c.writing.length && c.readings.length);
  for (const resource of c.resources) {
    assert.ok(resource.provider && resource.url && resource.verificationStatus);
  }
});
