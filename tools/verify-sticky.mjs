/* WHAT YOU SET IS WHAT YOU GET BACK.
 *
 * The tick was moved by the chart on the next reload - the tab saved the value and not the fact
 * that a person had chosen it, so a guard raised it and every cluster on screen was then
 * aggregated over a different band than the tool beside it. That is the worst shape a bug can
 * take: the control still says what happened, the user did not do it, and the only symptom is
 * that two charts of the same market disagree.
 *
 * It is also a CLASS, not an incident. Every one of these settings is something a person sets in
 * order to make this chart say the same thing as another one, and every one of them has some code
 * path that would like to help by changing it: a fitter, a guard, a migration, a default that
 * fires when a field reads as empty. So the class gets a gate rather than the instance.
 *
 * The test is the only one that can be believed here: set it the way a person does, RELOAD THE
 * PAGE, and read it back off the running chart. Not the store - the store was never the thing
 * that lied.
 *
 *   npm run serve
 *   npm run verify:sticky
 *   HOST=https://liquiditycharts.xyz npm run verify:sticky
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const HOST = process.env.HOST || 'http://localhost:8080';
const SETTLE = Number(process.env.SETTLE || 15000);

/* Everything a person changes in order to make two charts agree. Stated as settings paths,
   because that is what both the UI and the store speak, and read back through the running app's
   own accessor so a value that is stored and ignored still fails. */
const WANT = {
  'chart.tickSize': null,               // set through the toolbar, below - it has a guard on it
  'chart.clusterMode': 'Delta Cluster',
  'chart.textMode': 'Bid-Ask',
  'va.imbalancePerc': 250,
  'va.vaPerc': 68,
  'va.minStack': 3,
};

const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });

/* SEEDED BEFORE THE FIRST PAINT, not written into the store behind a running chart.
 *
 * The first version of this did the latter and reported a failure that was its own: the app holds
 * the settings tree in memory and writes the whole thing back on its next save, so a value poked
 * into localStorage underneath it is overwritten by a copy that never saw it. That is a race in
 * the test, not a bug in the product, and a gate that invents failures is worse than no gate.
 *
 * Seeding first is also what a returning user IS: their settings are already on disk when the
 * page opens. So the question this asks is the real one - the chart boots on these, and after a
 * reload they are still these. */
await ctx.addInitScript((pairs) => {
  try {
    const KEY = 'orderflow.settings.v7';
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const [p, value] of Object.entries(pairs)) {
      const [g, k] = p.split('.');
      raw[g] = raw[g] || {};
      raw[g][k] = value;
    }
    localStorage.setItem(KEY, JSON.stringify(raw));
  } catch { /* private mode: the defaults stand */ }
}, Object.fromEntries(Object.entries(WANT).filter(([, v]) => v !== null)));

const page = await ctx.newPage();
page.setDefaultNavigationTimeout(150_000);

const read = () => page.evaluate(async (paths) => {
  const S = await import('/lib/settings.js');
  const tree = S.loadSettings();
  const out = {};
  for (const p of paths) {
    const [g, k] = p.split('.');
    out[p] = tree[g]?.fields?.[k]?.value ?? null;
  }
  out['__tickControl'] = document.getElementById('tickVal')?.value ?? null;
  return out;
}, Object.keys(WANT));

const set = (path, value) => page.evaluate(async ([p, v]) => {
  const S = await import('/lib/settings.js');
  const tree = S.loadSettings();
  const [g, k] = p.split('.');
  if (!tree[g]?.fields?.[k]) return false;
  tree[g].fields[k].value = v;
  S.saveSettings(tree);
  return true;
}, [path, value]);

await page.goto(`${HOST}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(SETTLE);

let failed = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failed++;
};

/* THE TICK, through the control, because that is where the "a person chose this" flag is set and
   the flag is the whole point. Typing into the box is what a person does. */
await page.fill('#tickVal', '20');
await page.press('#tickVal', 'Enter');
await page.waitForTimeout(9000);
const tickSet = await page.evaluate(() => document.getElementById('tickVal')?.value);
ok('the tick takes the value typed into it', tickSet === '20', `reads ${tickSet}`);

/* Everything else arrived with the page. Check it took before asking whether it survives, so a
   field the app rejects on the way IN is a different failure from one it loses on the way out. */
const onBoot = await read();
for (const [path, value] of Object.entries(WANT)) {
  if (value === null) continue;
  ok(`${path} is taken on boot`, String(onBoot[path]) === String(value),
    `seeded ${value}, booted on ${onBoot[path]}`);
}

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(SETTLE + 2000);

const after = await read();
ok('the tick survives a reload', after.__tickControl === '20',
  `set 20, came back ${after.__tickControl}`);
for (const [path, value] of Object.entries(WANT)) {
  if (value === null) continue;
  const got = after[path];
  ok(`${path} survives a reload`, String(got) === String(value), `set ${value}, came back ${got}`);
}

await browser.close();
console.log(failed
  ? `\n${failed} setting(s) did not come back the way they were left.`
  : '\nEverything a person sets to make two charts agree comes back the way it was left.');
process.exit(failed ? 1 : 0);
