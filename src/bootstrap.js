import '../content.js';
import '../learning-core.js';
import '../app.js';
import { createClient } from '@supabase/supabase-js';
import { setupAuth } from './auth-controller.js';
import { createCloudRepository } from './cloud-repository.js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
let client = null;
let repository = null;

if (url && anonKey && !url.includes('YOUR_PROJECT_REF') && !anonKey.includes('YOUR_PUBLIC_ANON_KEY')) {
  try {
    client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      global: { headers: { 'x-client-info': 'deutsch-b2-hub-web/0.2.0' } }
    });
    repository = createCloudRepository(client);
  } catch (error) {
    console.error('Supabase configuration is invalid.', error);
  }
}

setupAuth(client, {
  googleEnabled: import.meta.env.VITE_GOOGLE_OAUTH_ENABLED === 'true',
  appUrl: import.meta.env.VITE_APP_URL || location.origin
});

let syncInFlight = false;
let syncAgain = false;
let remotePullNeeded = true;
let activeUserId = null;
async function syncLearningState() {
  if (!repository || !window.HUB_AUTH?.authenticated || !window.HUB_PROGRESS_PROVIDER) return;
  if (syncInFlight) { syncAgain = true; return; }
  syncInFlight = true;
  try {
    const snapshot = window.HUB_PROGRESS_PROVIDER.snapshot();
    const remote = await repository.syncSnapshot(snapshot, { pullRemote: remotePullNeeded });
    remotePullNeeded = false;
    window.HUB_PROGRESS_PROVIDER.applyRemote(remote);
  } catch (error) {
    console.warn('Cloud history sync failed; local learning remains available.', error);
    const toast = document.getElementById('toast');
    if (toast) { toast.textContent = 'Cloud sync is temporarily unavailable; your local progress is saved.'; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 3500); }
  } finally {
    syncInFlight = false;
    if (syncAgain) { syncAgain = false; queueMicrotask(syncLearningState); }
  }
}

window.addEventListener('hub-auth-changed', event => {
  const user = event.detail?.user;
  if (!user) { activeUserId = null; remotePullNeeded = true; return; }
  if (!window.HUB_PROGRESS_PROVIDER) return;
  if (activeUserId !== user.id) remotePullNeeded = true;
  activeUserId = user.id;
  // Supabase auth callbacks run under its session lock; defer follow-up API calls.
  setTimeout(async () => {
    try { await window.HUB_PROGRESS_PROVIDER.switchOwner(user.id); await syncLearningState(); }
    catch (error) { console.error('Account-local data isolation failed; cloud sync was stopped.', error); }
  }, 0);
});
window.addEventListener('hub-learning-updated', () => void syncLearningState());

if (!client) console.info('Supabase is not configured. The app is in local learning mode; account and cloud features are disabled.');
