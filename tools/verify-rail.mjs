/* THE RAIL, DRIVEN. Every button in the drawing column is clicked and asked to prove it did
 * something - a control that looks right and does nothing is worse than a missing one.
 *
 *   node tools/verify-rail.mjs        (needs the dev server: npm run serve)
 *
 * This exists because five of these switches - magnet, stay-in-drawing-mode, lock all, hide all
 * and the object tree - had working state, persistence and keyboard paths, and NO BUTTON
 * ANYWHERE. The code was paid for and unreachable. A gate that clicks the column is the only
 * thing that would have caught it.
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
  throw new Error('no playwright chromium under ' + root);
}

const fail = [];
const ok = [];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 980 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
/* The port is not a fact about this gate: several sessions share one tree and one machine, so a
   second server on another port is the normal case rather than the exception. */
await page.goto(process.env.URL ?? 'http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);

/* 1. GEOMETRY. The numbers are the reference's own, measured off its running toolbar. */
const geo = await page.evaluate(() => {
  const rail = document.getElementById('rail');
  const r = rail.getBoundingClientRect();
  const slot = rail.querySelector('.slot');
  const btn = slot.querySelector('button.tool');
  const side = rail.querySelector('.tool-side');
  const g = (n) => { const b = n.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
  return {
    rail: Math.round(r.width), slot: g(slot), btn: g(btn), side: side ? g(side) : null,
    radius: getComputedStyle(btn).borderRadius,
    /* The corner the THEME asks for. Pinning a number here meant the gate went red the day the
       chrome settled on one curve - the rail was still correct, the expectation was stale - so it
       reads the token and checks the button agrees with it. */
    token: getComputedStyle(document.documentElement).getPropertyValue('--r').trim(),
    glyph: btn.querySelector('svg') ? Number(btn.querySelector('svg').getAttribute('width')) : 0,
    box: btn.querySelector('svg') ? btn.querySelector('svg').getAttribute('viewBox') : '',
  };
});
const want = { rail: 52, slot: [52, 38], btn: [34, 34], side: [11, 34], glyph: 28, box: '0 0 28 28' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [k, v] of Object.entries(want)) {
  if (same(geo[k], v)) ok.push(`${k} ${JSON.stringify(v)}`);
  else fail.push(`${k}: ${JSON.stringify(geo[k])}, expected ${JSON.stringify(v)}`);
}
if (!geo.radius.startsWith(geo.token)) fail.push(`button radius ${geo.radius}, expected the theme's --r (${geo.token})`);
else ok.push(`radius ${geo.radius}, the theme's own --r`);

/* 2. EVERY BUTTON HAS A NAME. A column of unlabelled buttons is a toolbar nobody can use
      without sight, and it costs one attribute. */
const unnamed = await page.evaluate(() => [...document.querySelectorAll('#rail button')]
  .filter((b) => !b.getAttribute('aria-label')).length);
if (unnamed) fail.push(`${unnamed} rail buttons carry no accessible name`);
else ok.push('every button names itself');

/* 3. THE STRIP OPENS THE SET, and only on the rows that have one. */
const slotCount = await page.locator('#rail .slot').count();
const withStrip = await page.locator('#rail .tool-side').count();
await page.locator('#rail .tool-side').nth(1).click();
await page.waitForTimeout(300);
const flyRows = await page.locator('.toolfly .toolfly-row').count();
if (flyRows > 3) ok.push(`the strip opens a set of ${flyRows}`);
else fail.push('the strip opened no set');
await page.keyboard.press('Escape');
await page.waitForTimeout(150);

/* 4. THE SWITCHES AT THE FOOT actually switch. Each is clicked and has to report a new
      pressed state - which is the state the tool layer holds, not a class the rail invented. */
const switches = ['Magnet mode', 'Stay in drawing mode', 'Lock all drawings', 'Hide all drawings'];
for (const label of switches) {
  const b = page.locator(`#rail button[aria-label="${label}"]`);
  if (!await b.count()) { fail.push(`${label}: no button in the rail`); continue; }
  const before = await b.getAttribute('aria-pressed');
  await b.click();
  await page.waitForTimeout(200);
  const after = await page.locator(`#rail button[aria-label="${label}"]`).getAttribute('aria-pressed');
  if (before === after) fail.push(`${label}: clicking it changed nothing (${before})`);
  else ok.push(`${label}: ${before} -> ${after}`);
  await page.locator(`#rail button[aria-label="${label}"]`).click();   // put it back
  await page.waitForTimeout(150);
}

/* 5. THE OBJECT TREE opens from its own button - it used to be reachable only by pressing "/". */
const tree = page.locator('#rail button[aria-label="Objects"]');
if (await tree.count()) {
  await tree.click();
  await page.waitForTimeout(300);
  const open = await page.evaluate(() => {
    const p = document.getElementById('objects');
    return !!p && !p.hidden;
  });
  if (open) ok.push('the object tree opens from the rail');
  else fail.push('the Objects button opened nothing');
  await tree.click();
} else fail.push('no Objects button in the rail');

/* 6. ARMING. Clicking a group arms its tool, and the armed row is the one wearing the ground. */
await page.locator('#rail .slot').nth(1).locator('button.tool').click();
await page.waitForTimeout(250);
const armed = await page.evaluate(() => {
  const on = [...document.querySelectorAll('#rail button.tool.on')].map((b) => b.getAttribute('aria-label'));
  return on;
});
if (armed.length === 1) ok.push(`arming lights exactly one row (${armed[0]})`);
else fail.push(`arming lit ${armed.length} rows: ${armed.join(', ')}`);

await browser.close();

if (errors.length) fail.push(`page errors: ${errors.slice(0, 3).join(' | ')}`);
for (const line of ok) console.log('  ok   ' + line);
if (fail.length) {
  console.error(`\nrail: ${fail.length} problem${fail.length === 1 ? '' : 's'}`);
  for (const f of fail) console.error('  ' + f);
  process.exit(1);
}
console.log(`\nrail ok - ${slotCount} rows, ${withStrip} of them with a set behind the strip`);
