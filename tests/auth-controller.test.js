import test from 'node:test';
import assert from 'node:assert/strict';
import { setupAuth } from '../src/auth-controller.js';

function makeElement() {
  const handlers = {};
  return {
    value: '', textContent: '', innerHTML: '', required: false, disabled: false,
    style: {}, open: false, handlers,
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(type, fn) { handlers[type] = fn; },
    async fire(type, event = {}) { return handlers[type]?.({ preventDefault() {}, ...event }); },
    click() { return handlers.click?.({ preventDefault() {} }); },
    showModal() { this.open = true; },
    close() { this.open = false; },
    setAttribute() {}
  };
}

function authFixture() {
  const selectors = new Map();
  const ids = ['auth-root', 'auth-button', 'auth-form', 'auth-status', 'auth-submit', 'auth-mode', 'auth-reset', 'auth-google', 'auth-logout', 'auth-email', 'auth-password', 'auth-confirm', 'auth-password-wrap', 'auth-confirm-wrap', 'auth-title', 'auth-caption', '.auth-close-row button', 'dialog'];
  for (const id of ids) selectors.set(id, makeElement());
  selectors.get('dialog').querySelector = () => makeElement();
  selectors.get('auth-root').querySelector = query => selectors.get(query.slice(1)) || selectors.get(query);
  const emitted = [];
  globalThis.window = { dispatchEvent: event => { emitted.push(event); return true; } };
  globalThis.CustomEvent = class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  globalThis.location = { origin: 'https://hub.example.test' };
  globalThis.document = { getElementById: id => selectors.get(id) };
  const calls = [];
  const listeners = [];
  const client = { auth: {
    onAuthStateChange: fn => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: null }, error: null }),
    signUp: async data => { calls.push(['signUp', data]); return { data: { user: { id: 'student', email: data.email }, session: null }, error: null }; },
    signInWithPassword: async data => { calls.push(['signInWithPassword', data]); return { data: { user: { id: 'student', email: data.email }, session: {} }, error: null }; },
    resetPasswordForEmail: async (email, options) => { calls.push(['resetPasswordForEmail', email, options]); return { data: {}, error: null }; },
    updateUser: async data => { calls.push(['updateUser', data]); return { data: {}, error: null }; },
    signInWithOAuth: async data => { calls.push(['signInWithOAuth', data]); return { data: {}, error: null }; },
    signOut: async () => { calls.push(['signOut']); return { error: null }; }
  } };
  return { selectors, calls, listeners, emitted, client };
}

test('signup and password reset use provider methods and safe redirect URLs', async () => {
  const f = authFixture();
  setupAuth(f.client, { appUrl: 'https://hub.example.test', googleEnabled: false });
  await new Promise(setImmediate);
  const root = f.selectors.get('auth-root');
  f.selectors.get('auth-button').click();
  f.selectors.get('auth-mode').click();
  f.selectors.get('auth-email').value = 'learner@example.test';
  f.selectors.get('auth-password').value = 'passphrase-123';
  f.selectors.get('auth-confirm').value = 'passphrase-123';
  await f.selectors.get('auth-form').fire('submit');
  assert.equal(f.calls[0][0], 'signUp');
  assert.equal(f.calls[0][1].options.emailRedirectTo, 'https://hub.example.test/');
  assert.match(f.selectors.get('auth-status').textContent, /Check your email/);
  f.selectors.get('auth-reset').click();
  await root.querySelector('#auth-form').fire('submit');
  assert.equal(f.calls[1][0], 'resetPasswordForEmail');
  assert.match(f.selectors.get('auth-status').textContent, /reset email has been sent/);
});

test('provider errors are surfaced without echoing a submitted password', async () => {
  const f = authFixture();
  f.client.auth.signInWithPassword = async () => ({ data: null, error: new Error('Invalid login credentials') });
  setupAuth(f.client);
  await new Promise(setImmediate);
  f.selectors.get('auth-button').click();
  f.selectors.get('auth-email').value = 'learner@example.test';
  f.selectors.get('auth-password').value = 'private-password';
  await f.selectors.get('auth-form').fire('submit');
  assert.equal(f.selectors.get('auth-status').textContent, 'Invalid login credentials');
  assert.equal(f.selectors.get('auth-status').textContent.includes('private-password'), false);
  assert.equal(f.calls.length, 0);
});

test('optional OAuth and sign-out are delegated to the auth provider', async () => {
  const f = authFixture();
  setupAuth(f.client, { googleEnabled: true, appUrl: 'https://hub.example.test' });
  await new Promise(setImmediate);
  f.selectors.get('auth-button').click();
  await f.selectors.get('auth-google').click();
  assert.equal(f.calls[0][0], 'signInWithOAuth');
  assert.equal(f.calls[0][1].provider, 'google');
  f.listeners[0]('SIGNED_IN', { user: { id: 'student', email: 'learner@example.test' } });
  assert.equal(window.HUB_AUTH.authenticated, true);
  assert.equal(window.HUB_AUTH.email, 'learner@example.test');
  await f.selectors.get('auth-logout').click();
  assert.equal(f.calls[1][0], 'signOut');
});

test('missing provider config leaves account features explicitly disabled', () => {
  const f = authFixture();
  const result = setupAuth(null);
  f.selectors.get('auth-button').click();
  assert.equal(result.configured, false);
  assert.equal(window.HUB_AUTH.authenticated, false);
  assert.match(f.selectors.get('auth-status').textContent, /not configured/);
});
