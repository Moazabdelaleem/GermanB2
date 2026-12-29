import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('all primary navigation routes render without runtime errors', async () => {
  const elements = new Map();
  const listeners = new Map();
  const memory = new Map();
  const node = id => {
    if (!elements.has(id)) elements.set(id, {
      id, innerHTML: '', textContent: '', value: '', dataset: {},
      classList: { add() {}, remove() {}, toggle() { return false; } },
      setAttribute() {}, addEventListener() {}, click() {}
    });
    return elements.get(id);
  };
  const document = {
    getElementById: node,
    querySelectorAll: () => [],
    querySelector: () => node('query-result'),
    addEventListener() {},
    createElement: () => node('created')
  };
  const context = {
    document,
    location: { hash: '' },
    localStorage: {
      getItem: key => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, String(value)),
      removeItem: key => memory.delete(key)
    },
    addEventListener: (type, cb) => listeners.set(type, cb),
    dispatchEvent: () => true,
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    String,
    Object,
    Array,
    Map,
    Set,
    Blob,
    URL,
    Event: class Event { constructor(type) { this.type = type; } },
    confirm: () => true
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  for (const file of ['content.js', 'learning-core.js', 'app.js']) {
    vm.runInContext(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'), context, { filename: file });
  }
  const routes = ['dashboard','roadmap','lessons','daily','hoeren','sprechen','schreiben','lesen','grammatik','wortschatz','mistakes','assessments','progress','knowledge','settings'];
  for (const route of routes) {
    context.location.hash = `#${route}`;
    listeners.get('hashchange')();
    assert.ok(node('app').innerHTML.length > 100, `${route} should render a real page`);
  }
  context.location.hash = '#lesson/a2-weil';
  listeners.get('hashchange')();
  assert.match(node('app').innerHTML, /Satzbau mit weil/);
  context.beginLesson('a2-weil');
  context.selectChoice('q-001', 1);
  context.submitQuestion('q-001');
  assert.match(node('lesson-quiz').innerHTML, /Correct/);
  assert.equal(context.HUB_PROGRESS_PROVIDER.snapshot().attempts.length, 1);
  assert.ok(memory.has('deutsch-b2-hub-v1'), 'learner attempt persists to local storage');
  context.HUB_PROGRESS_PROVIDER.switchOwner('student-a');
  context.HUB_PROGRESS_PROVIDER.switchOwner('student-b');
  assert.equal(context.HUB_PROGRESS_PROVIDER.snapshot().attempts.length, 0, 'another account does not receive the previous account’s local attempts');
  context.HUB_PROGRESS_PROVIDER.switchOwner('student-a');
  assert.equal(context.HUB_PROGRESS_PROVIDER.snapshot().attempts.length, 1, 'switching back restores the original account-local records');
});
