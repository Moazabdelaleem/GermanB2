const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

function renderDialog(root) {
  root.innerHTML = `<dialog class="auth-dialog" aria-labelledby="auth-title"><form method="dialog" class="auth-close-row"><button class="btn ghost small" aria-label="Close account dialog">Close</button></form><div class="eyebrow">ACCOUNT</div><h2 class="page-title" id="auth-title">Sign in to sync your learning</h2><p class="page-subtitle" id="auth-caption">When signed in, submitted practice answers and lesson progress sync to your private account. Local learning remains available if cloud sync is offline.</p><div id="auth-status" class="small-text" role="status" aria-live="polite"></div><form id="auth-form"><label class="field-label" for="auth-email">Email</label><input id="auth-email" class="text-input" type="email" autocomplete="email" required><div id="auth-password-wrap"><label class="field-label" for="auth-password">Password</label><input id="auth-password" class="text-input" type="password" autocomplete="current-password" minlength="8"></div><div id="auth-confirm-wrap" class="hidden"><label class="field-label" for="auth-confirm">Confirm password</label><input id="auth-confirm" class="text-input" type="password" autocomplete="new-password" minlength="8"></div><button id="auth-submit" class="btn" style="width:100%;margin-top:16px">Sign in</button></form><div class="auth-actions"><button class="btn ghost small" id="auth-mode">Create account</button><button class="btn ghost small" id="auth-reset">Forgot password?</button></div><button class="btn secondary" id="auth-google" style="width:100%;margin-top:10px">Continue with Google</button><button class="btn ghost" id="auth-logout" style="display:none;width:100%;margin-top:10px">Sign out</button><p class="small-text muted">Email verification and password reset are sent by the configured authentication provider. Do not share your password.</p></dialog>`;
  return root.querySelector('dialog');
}

export function setupAuth(client, { googleEnabled = false, appUrl = location.origin } = {}) {
  const root = document.getElementById('auth-root');
  const button = document.getElementById('auth-button');
  if (!root || !button) return;
  const dialog = renderDialog(root);
  const form = root.querySelector('#auth-form');
  const status = root.querySelector('#auth-status');
  const submit = root.querySelector('#auth-submit');
  const modeButton = root.querySelector('#auth-mode');
  const resetButton = root.querySelector('#auth-reset');
  const googleButton = root.querySelector('#auth-google');
  const logoutButton = root.querySelector('#auth-logout');
  let mode = 'login';
  let user = null;
  let busy = false;

  const tell = message => { status.textContent = message; };
  const setBusy = value => { busy = value; submit.disabled = value; submit.textContent = value ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : mode === 'update' ? 'Update password' : 'Sign in'; };
  const setMode = value => {
    mode = value;
    root.querySelector('#auth-title').textContent = value === 'signup' ? 'Create your account' : value === 'reset' ? 'Reset your password' : value === 'update' ? 'Choose a new password' : user ? 'Your account' : 'Sign in to sync your learning';
    root.querySelector('#auth-password-wrap').classList.toggle('hidden', value === 'reset');
    root.querySelector('#auth-confirm-wrap').classList.toggle('hidden', value !== 'signup' && value !== 'update');
    root.querySelector('#auth-password').required = value !== 'reset';
    root.querySelector('#auth-confirm').required = value === 'signup' || value === 'update';
    submit.style.display = user && value === 'login' ? 'none' : '';
    modeButton.style.display = value === 'reset' || value === 'update' ? 'none' : '';
    resetButton.style.display = value === 'reset' || value === 'signup' || value === 'update' ? 'none' : '';
    logoutButton.style.display = user ? '' : 'none';
    googleButton.style.display = googleEnabled && value === 'login' && !user ? '' : 'none';
    modeButton.textContent = value === 'signup' ? 'Already have an account? Sign in' : 'Create account';
    tell(''); setBusy(false);
  };
  const publishUser = next => {
    user = next || null;
    button.textContent = user ? (user.email?.split('@')[0] || 'Account') : 'Sign in';
    button.title = user ? `Signed in as ${user.email}` : 'Account and sign in';
    window.HUB_AUTH = Object.freeze({ configured: !!client, authenticated: !!user, email: user?.email || null });
    window.dispatchEvent(new CustomEvent('hub-auth-changed', { detail: { user: user ? { id: user.id, email: user.email } : null } }));
    if (dialog.open) setMode('login');
  };

  button.addEventListener('click', () => { setMode('login'); if (!client) tell('Cloud authentication is not configured in this deployment. Local learning remains available.'); dialog.showModal(); });
  root.querySelector('.auth-close-row button').addEventListener('click', e => { e.preventDefault(); dialog.close(); });
  modeButton.addEventListener('click', () => setMode(mode === 'signup' ? 'login' : 'signup'));
  resetButton.addEventListener('click', () => setMode('reset'));
  googleButton.addEventListener('click', async () => {
    if (!client || busy) return;
    setBusy(true);
    try { const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${appUrl}/` } }); if (error) throw error; }
    catch (error) { tell(error.message || 'Google sign-in failed. Try email sign-in.'); setBusy(false); }
  });
  logoutButton.addEventListener('click', async () => {
    if (!client) return;
    setBusy(true);
    try { const { error } = await client.auth.signOut(); if (error) throw error; dialog.close(); }
    catch (error) { tell(error.message || 'Sign out failed.'); setBusy(false); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!client || busy) { tell('Configure the Supabase project URL and public anon key to enable account features.'); return; }
    const email = root.querySelector('#auth-email').value.trim();
    const password = root.querySelector('#auth-password').value;
    const confirmation = root.querySelector('#auth-confirm').value;
    if ((mode === 'signup' || mode === 'update') && password !== confirmation) { tell('Passwords do not match.'); return; }
    setBusy(true);
    try {
      let result;
      if (mode === 'signup') result = await client.auth.signUp({ email, password, options: { emailRedirectTo: `${appUrl}/` } });
      else if (mode === 'reset') result = await client.auth.resetPasswordForEmail(email, { redirectTo: `${appUrl}/` });
      else if (mode === 'update') result = await client.auth.updateUser({ password });
      else result = await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup') tell(result.data?.session ? 'Account created. You are signed in.' : 'Account created. Check your email to verify your address before signing in.');
      else if (mode === 'reset') tell('If the address belongs to an account, a password reset email has been sent.');
      else if (mode === 'update') { tell('Password updated.'); setMode('login'); }
      else { tell('Signed in. Your account data is protected by database access policies.'); setTimeout(() => dialog.close(), 500); }
    } catch (error) {
      tell(error.message || 'Authentication failed. Check your details and try again.');
    } finally { setBusy(false); }
  });

  if (!client) {
    publishUser(null);
    googleButton.style.display = 'none';
    return { configured: false };
  }
  client.auth.onAuthStateChange((event, session) => {
    publishUser(session?.user || null);
    if (event === 'PASSWORD_RECOVERY') { setMode('update'); if (!dialog.open) dialog.showModal(); }
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) tell('Unable to restore the saved sign-in session. Please sign in again.');
    publishUser(data?.session?.user || null);
  }).catch(() => tell('Unable to restore the saved sign-in session. Please sign in again.'));
  return { configured: true };
}
