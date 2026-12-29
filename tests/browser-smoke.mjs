import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const host = 'http://127.0.0.1:4174';
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const env = { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_GOOGLE_OAUTH_ENABLED: 'false' };
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4174', '--strictPort'], { cwd: process.cwd(), env, stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { const response = await fetch(host); if (response.ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw new Error(`Vite test server exited with ${server.exitCode}`);
    await delay(150);
  }
  assert.ok(ready, 'Vite test server did not start');
  browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const runtimeErrors = [];
  const networkErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) networkErrors.push(`${response.status()} ${response.url()}`); });
  page.on('console', message => { if (message.type() === 'error') runtimeErrors.push(`${message.text()} @ ${JSON.stringify(message.location())}`); });
  await page.goto(host, { waitUntil: 'networkidle' });
  assert.match(await page.title(), /Deutsch B2 Hub/);
  assert.match(await page.locator('h1').innerText(), /Good|German journey/i);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const axeFindings = [];
  const auditPage = async label => {
    const result = await page.evaluate(async () => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } }));
    axeFindings.push(...result.violations.map(v => ({ page: label, id: v.id, impact: v.impact, description: v.description, nodes: v.nodes.map(n => n.target) })));
  };
  const answerSkillActivity = async (prefix, contentKey, missFirst = false) => {
    const questions = await page.evaluate(key => window.HUB_CONTENT[key][0].questions, contentKey);
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (q.type === 'mcq') {
        const answer = missFirst && i === 0 ? (q.answer + 1) % q.options.length : q.answer;
        await page.locator('.option').nth(answer).click();
      } else if (q.type === 'tf') {
        const answer = missFirst && i === 0 ? !q.answer : q.answer;
        await page.getByRole('button', { name: answer ? 'True' : 'False' }).click();
      } else {
        const answer = missFirst && i === 0 ? 'incorrect practice response' : Array.isArray(q.answer) ? q.answer[0] : String(q.answer);
        await page.locator(`#input-${prefix}-${i}`).fill(answer);
      }
    }
    await page.getByRole('button', { name: prefix === 'listen' ? 'Submit listening answers' : 'Submit reading answers' }).click();
    return questions;
  };
  await auditPage('dashboard');

  const routes = ['roadmap','lessons','daily','hoeren','sprechen','schreiben','lesen','grammatik','wortschatz','mistakes','assessments','progress','knowledge','settings'];
  for (const route of routes) {
    await page.locator(`[data-page="${route}"]`).click();
    assert.ok(await page.locator('#app h1').count(), `${route} has a heading`);
    assert.ok((await page.locator('#app').innerText()).trim().length > 30, `${route} renders useful content`);
    await auditPage(route);
  }

  // Complete the first lesson against the real browser bundle and its actual answer engine.
  await page.locator('[data-page="lessons"]').click();
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  assert.match(await page.locator('#app h1').innerText(), /Satzbau mit weil/);
  await auditPage('lesson introduction and transfer practice');
  await page.getByRole('button', { name: /Begin practice/ }).click();
  await auditPage('lesson question');
  const questions = await page.evaluate(() => window.HUB_CONTENT.questions.filter(q => q.lessonId === 'a2-weil'));
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (q.type === 'mcq') await page.locator('#lesson-quiz .option').nth(q.answer).click();
    else if (q.type === 'tf') await page.getByRole('button', { name: q.answer ? 'True' : 'False' }).click();
    else await page.locator('#answer-input').fill(Array.isArray(q.answer) ? q.answer[0] : String(q.answer));
    await page.getByRole('button', { name: 'Check answer' }).click();
    assert.match(await page.locator('#lesson-quiz .feedback b').innerText(), /Correct/, `lesson question ${i + 1} grades correctly`);
    await page.getByRole('button', { name: i === questions.length - 1 ? 'Finish lesson' : 'Next question →' }).click();
  }
  assert.match(await page.locator('#app').innerText(), /LESSON COMPLETE/);
  await page.reload({ waitUntil: 'networkidle' });
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')));
  assert.equal(persisted.progress['a2-weil']?.status, 'completed', 'lesson completion persists through browser reload');
  assert.equal(persisted.attempts.length, questions.length, 'all first-lesson attempts remain in history');

  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  await auditPage('lesson resume after reload');

  // Exercise every core activity with real DOM input and persisted state.
  await page.locator('[data-page="daily"]').click();
  const dailyCheck = page.getByRole('checkbox', { name: 'Mark Grammar focus complete' });
  await dailyCheck.check();
  assert.equal(await dailyCheck.isChecked(), true, 'daily plan tasks can be completed');

  await page.locator('[data-page="hoeren"]').click();
  const listeningQuestions = await answerSkillActivity('listen', 'listening');
  assert.equal(await page.locator('#listen-transcript').evaluate(el => el.classList.contains('hidden')), false, 'listening transcript reveals after submission');
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')).attempts.length >= 10 + window.HUB_CONTENT.listening[0].questions.length));

  await page.locator('[data-page="sprechen"]').click();
  await page.locator('#speak-text').fill('Ich lerne Deutsch, weil ich später in Deutschland studieren möchte.');
  await page.locator('#sp-g').focus();
  await page.locator('#sp-g').press('ArrowRight');
  await page.getByRole('button', { name: 'Save response', exact: true }).click();
  assert.match(await page.locator('#app').innerText(), /speaking history/i, 'speaking self-review saves');

  await page.locator('[data-page="schreiben"]').click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  await page.locator('#writing-text').fill('Ich lerne Deutsch, weil ich später in Deutschland studieren möchte. Das ist wichtig für meine Zukunft.');
  await page.getByRole('button', { name: 'Save & review' }).click();
  assert.match(await page.locator('#writing-result').innerText(), /score|automatic grammar/i, 'writing submission produces local review');

  await page.locator('[data-page="lesen"]').click();
  const readingQuestions = await answerSkillActivity('read', 'readings', true);
  await page.locator('[data-page="mistakes"]').click();
  await page.waitForFunction(() => location.hash === '#mistakes');
  await page.getByRole('heading', { name: 'Mistake journal', exact: true }).waitFor();
  assert.match(await page.locator('#app').innerText(), /Review queue/);
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')).mistakes.length > 0), 'missed reading answer is retained in the mistake journal');

  await page.locator('[data-page="wortschatz"]').click();
  await page.locator('.flashcard').press('Enter');
  await page.getByRole('button', { name: /I know it/ }).click();
  assert.ok(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')).vocab).length > 0), 'keyboard-operated vocabulary review persists');

  await page.locator('[data-page="assessments"]').click();
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  for (let i = 0; i < 10; i++) {
    const prompt = await page.locator('.question-prompt').innerText();
    const q = await page.evaluate(text => window.HUB_CONTENT.questions.find(item => item.prompt === text), prompt);
    assert.ok(q, `assessment question ${i + 1} maps to the starter bank`);
    if (q.type === 'mcq') await page.locator('.option').nth(q.answer).click();
    else if (q.type === 'tf') await page.getByRole('button', { name: q.answer ? 'True' : 'False' }).click();
    else await page.locator('#assess-input').fill(Array.isArray(q.answer) ? q.answer[0] : String(q.answer));
    await page.locator('.answer-actions .btn').last().click();
  }
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')).assessments.length === 1), 'assessment result persists');

  await page.locator('[data-page="settings"]').click();
  await page.locator('#profile-name').fill('Browser test learner');
  await page.locator('#daily-minutes').selectOption('45');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('deutsch-b2-hub-v1')).settings.dailyMinutes), 45, 'settings persist');

  // Day 1 transfer exercise is separate from the quiz and remains completable.
  await page.locator('[data-page="lessons"]').click();
  await page.getByRole('button', { name: 'Review', exact: true }).first().click();
  const transferAnswers = [
    'Ich lerne Deutsch, weil ich in Deutschland arbeiten möchte.',
    'Ich bin müde, weil ich gestern wenig geschlafen habe.',
    'Ich möchte einen Master machen, weil ich meine Karriere verbessern möchte.',
    'Ich übe jeden Tag, weil ich sicherer sprechen möchte.',
    'Ich lese deutsche Nachrichten, weil ich neue Wörter lernen möchte.'
  ];
  for (const [i, answer] of transferAnswers.entries()) await page.locator('.day-translate').nth(i).fill(answer);
  await page.locator('#day-one-writing').fill('Ich übe, weil ich sicher sprechen möchte. Ich lese, weil ich neue Wörter lernen möchte. Ich höre, weil ich Aussprache verbessern möchte. Ich schreibe, weil ich Fehler erkennen möchte. Ich wiederhole, weil ich Fortschritt sehen möchte.');
  await page.locator(`[onclick="submitDayOne()"]`).click();
  assert.match(await page.locator('#day-one-result').innerText(), /Translations: 5\/5/);

  await page.goto(host, { waitUntil: 'networkidle' });
  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    for (const route of routes) {
      await page.evaluate(route => { location.hash = `#${route}`; }, route);
      await page.waitForFunction(route => location.hash === `#${route}`, route);
      await page.waitForFunction(() => document.querySelector('#app h1'));
      const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth }));
      assert.ok(dimensions.document <= dimensions.viewport, `horizontal overflow on ${route} at ${width}px: ${JSON.stringify(dimensions)}`);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { location.hash = '#dashboard'; });
  await page.waitForFunction(() => location.hash === '#dashboard');
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  await auditPage('mobile dashboard');
  const menu = page.getByRole('button', { name: 'Toggle navigation' });
  assert.equal(await menu.isVisible(), true);
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  await page.locator('[data-page="lessons"]').click();
  await page.waitForFunction(() => document.getElementById('menu-toggle').getAttribute('aria-expanded') === 'false');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'mobile drawer closes after navigation');
  await menu.click();
  await page.waitForFunction(() => document.querySelector('#sidebar').getBoundingClientRect().left >= 0);
  await page.mouse.move(130, 500);
  await page.mouse.wheel(0, 900);
  const settingsLink = page.locator('[data-page="settings"]');
  await settingsLink.evaluate(el => el.scrollIntoView({ block: 'nearest' }));
  await settingsLink.click();
  assert.equal(new URL(page.url()).hash, '#settings', 'bottom-of-drawer settings link is reachable after scrolling');

  assert.deepEqual(runtimeErrors, [], `browser runtime errors: ${runtimeErrors.join('; ')}; network: ${networkErrors.join('; ')}`);
  assert.deepEqual(networkErrors, [], `browser network errors: ${networkErrors.join('; ')}`);
  if (axeFindings.length) console.log(`Axe WCAG 2.1 A/AA violations: ${JSON.stringify(axeFindings)}`);
  if (axeFindings.some(x => x.impact === 'critical' || x.impact === 'serious')) process.exitCode = 1;
  console.log(`Browser checks passed: ${routes.length} navigation routes, lesson and transfer practice, listening, reading, speaking, writing, vocab, assessments, settings, persistence, 6 viewport widths, mobile drawer. Axe findings: ${axeFindings.length}.`);
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
