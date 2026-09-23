/* Squawk desk probe: drive the real UI the way the owner does - open the news view, press the
 * toolbar button, turn the voice on, open Settings, press the test line, press Replay - and
 * report what actually happens: window opened? settings painted? test answered 200? any console
 * error at any step? Screenshots land in _sq/ so a human can see what the machine saw.
 *
 *   node tools/_sqprobe.mjs https://liquiditycharts.xyz
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const OUT = '_sq';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
const notes = [];
const note = (s) => { notes.push(s); console.log('  · ' + s); };
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
page.on('response', (r) => {
  if (r.url().includes('/api/news/squawk')) {
    notes.push(`squawk resp: ${r.status()} ${r.url().slice(BASE.length, BASE.length + 60)}`);
  }
});
page.on('response', (r) => {
  if (r.url().includes('/api/news/squawk/') && r.status() >= 400) {
    errors.push(`squawk api ${r.status()} ${r.url().replace(BASE, '')}`);
  }
});

await page.goto(`${BASE}/chart.html?panel=probe&view=news`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.nw-row', { timeout: 25_000 });
note('news view painted rows');

/* 1. the toolbar button exists and is labelled something a human understands */
const sqBtn = page.locator('.nw-tool', { hasText: 'Squawk' }).first();
if (!(await sqBtn.count())) { errors.push('NO Squawk button in the news toolbar'); }
else note('toolbar Squawk button found: ' + (await sqBtn.textContent()).trim());

/* 2. press it: first press arms, and the desk must open */
await sqBtn.click();
await page.waitForTimeout(600);
const win = page.locator('.squawk-win');
const winOpen = await win.count();
note(winOpen ? 'desk window opened on arm' : 'desk window did NOT open on arm');
if (winOpen) await page.screenshot({ path: join(OUT, '1-desk.png') });

/* 3. the desk has the three verbs and a state */
for (const label of ['Start the voice', 'Stop the voice', 'Replay last headline', 'Settings']) {
  const b = page.locator('.squawk-win button', { hasText: label }).first();
  note(`button "${label}": ${await b.count() ? 'present' : 'MISSING'}`);
}

/* 4b. THE HERO BUTTON MUST ACTUALLY ARM. This exact regression shipped once: a rebuilt desk
   drew a beautiful Start button with no click handler, and "doesn't turn green" was the bug
   report. Press it, then demand the module state agrees. */
const armBtn = page.locator('.squawk-win .sq-arm').first();
if (await armBtn.count()) {
  await armBtn.click();
  await page.waitForTimeout(600);
  const st = await page.evaluate('window.__sq ? window.__sq() : null');
  note('after Start press: ' + JSON.stringify(st));
  if (!st || st.armed !== true) errors.push('Start the voice did NOT arm the desk');
  const onCount = await page.locator('.squawk-win .sq-arm.on').count();
  note(onCount ? 'arm button turned green' : 'arm button DID NOT turn green');
  if (!onCount) errors.push('arm button did not turn green');
  await page.screenshot({ path: join(OUT, '2b-armed.png') });
} else {
  errors.push('no arm button in the desk');
}

/* 4. Settings paints, and the test line is in it */
await page.locator('.squawk-win button', { hasText: 'Settings' }).first().click();
await page.waitForTimeout(700);
const testBtn = page.locator('.squawk-win .sq-test');
const testCount = await testBtn.count();
note(testCount ? 'Settings panel painted with a test button' : 'Settings panel DID NOT paint a test button');
if (testCount) await page.screenshot({ path: join(OUT, '2-settings.png') });

/* 5. press the test line: the endpoint must answer 200 and the panel must say so */
if (testCount) {
  const resp = page.waitForResponse((r) => r.url().includes('/api/news/squawk/test'), { timeout: 15_000 })
    .catch(() => null);
  await testBtn.click();
  const r = await resp;
  note(r ? `test line answered ${r.status()}` : 'test line got NO response within 15s');
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: join(OUT, '3-after-test.png') });
}

/* 6. the log must paint rows (the seed), and Replay must be enabled with rows present */
await page.waitForSelector('.squawk-win .sq-row', { timeout: 10_000 })
  .then(() => note('desk log painted rows from the seed'))
  .catch(() => errors.push('desk log never painted rows within 10s'));
const dbg = await page.evaluate(() => (window.__sq ? window.__sq() : 'no hook'))
  .catch((e) => 'eval fail: ' + e.message);
note('desk internals: ' + JSON.stringify(dbg));
const raw = await page.evaluate(() => new Promise((res) => {
  const e2 = new EventSource('/api/news/squawk?armed=0');
  const t = setTimeout(() => { e2.close(); res('TIMEOUT: no message in 8s'); }, 8000);
  e2.onmessage = (m) => { clearTimeout(t); const n = m.data.length; e2.close(); res('MESSAGE received, bytes=' + n); };
  e2.onerror = () => {};
})).catch((e) => 'eval fail: ' + e.message);
note('raw ES in page: ' + raw);
const rawNews = await page.evaluate(() => new Promise((res) => {
  const e3 = new EventSource('/api/news');
  const t = setTimeout(() => { e3.close(); res('TIMEOUT: no message in 8s'); }, 8000);
  e3.onmessage = (m) => { clearTimeout(t); e3.close(); res('MESSAGE received, bytes=' + m.data.length); };
  e3.onerror = () => {};
})).catch((e) => 'eval fail: ' + e.message);
note('raw news ES in page: ' + rawNews);
const replay = page.locator('.squawk-win button', { hasText: 'Replay' }).first();
if (await replay.count()) {
  const disabled = await replay.isDisabled();
  note(disabled ? 'Replay is DISABLED (no log or disarmed)' : 'Replay is enabled');
  if (!disabled) {
    await replay.click();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: join(OUT, '4-after-replay.png') });
  }
}

/* 7. close the desk: the frame's own close button, the one the owner could not find */
const closeBtn = page.locator('.squawk-win .win-btn').last();
if (await closeBtn.count()) {
  await closeBtn.click();
  await page.waitForTimeout(400);
  note((await page.locator('.squawk-win').count()) ? 'desk did NOT close' : 'desk closed cleanly');
} else {
  errors.push('NO close button found on the desk window frame');
}

console.log('\n== ERRORS ==');
console.log(errors.length ? errors.join('\n') : '(none)');
console.log('\n== NOTES ==');
console.log(notes.join('\n'));
await browser.close();
if (errors.length) process.exit(1);
