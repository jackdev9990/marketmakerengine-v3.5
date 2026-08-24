/* Does every control in a settings group actually change the picture?
 *
 *   node tools/audit-deadcontrols.mjs cluster            # one group
 *   node tools/audit-deadcontrols.mjs va,grid 2026-08-23 15m 50
 *
 * An audit, not a gate: it drives a real browser against a real server, one page load per control,
 * so it is minutes rather than seconds and it belongs beside audit-settings and audit-layout.
 *
 * HOW IT WORKS. The chart is frozen on a date - a live tape would change the picture on its own and
 * every control would look alive - then rendered twice per control: once at the shipped value, once
 * at a plainly different one. Identical pixels mean that control could not move a line.
 *
 * WHAT IT CANNOT SEE, and the reason every result needs reading rather than believing:
 *
 *   - A control behind a switch that is off. The size filter's threshold does nothing until the
 *     filter is on, and that is correct - pass its master switch in ENABLE below.
 *   - A pointer behaviour. Zoom sensitivity and crosshair snapping change nothing in a still.
 *   - Anything a MIGRATION forces. Every migration flag is planted before the page loads, or a
 *     one-shot that pins a value would overwrite the value under test and report it dead.
 *   - A value that happens to be equal. Two POC rules can agree on a given day.
 *
 * It has found four real ones so far: a period colour that no level followed, three "Use Raw POC"
 * switches selecting the heaviest row instead of the heaviest row, a size filter whose rows stayed
 * live while it was off, and a ramp colour that is the chart ground until another switch is turned
 * off.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaults } from '../web/lib/settings.js';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

const BASE = process.env.URL || 'http://localhost:8080';
const GROUPS = (process.argv[2] || 'cluster').split(',');
const DATE = process.argv[3] || new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const TF = process.argv[4] || '4h';
const TICK = Number(process.argv[5] || 150);

/* Master switches worth holding ON while a group is swept, so its rows are not all dead by
   definition. Add to this rather than reading a result that is only telling you the feature is
   switched off. */
const ENABLE = {
  va: [['va.showVa', true], ['va.showPoc', true], ['va.showNakedPoc', true],
    ['va.showImbalanceBoxes', true], ['va.showStackedImbalances', true], ['chart.textMode', 'Imbalance']],
  cluster: [['cluster.filterEnable', true], ['cluster.autoLowColor', false]],
  markers: [['markers.show', true]],
  mrk: [['markers.show', true], ['mrkDay.prices', true], ['mrkDay.enable', true]],
  fpbs: [['fpbs.show', true]],
  dbars: [['dbars.show', true]],
  tpo: [['tpo.show', true]],
  rekt: [['rekt.show', true]],
};

const FLAGS = [...new Set((readFileSync('web/app.js', 'utf8').match(/orderflow\.migrated\.[A-Za-z0-9]+/g) || []))];

/** A value plainly different from the shipped one, per kind. */
function other(field) {
  if (field.disabled) return null;
  if (field.kind === 'bool') return !field.value;
  if (field.kind === 'num') {
    const hi = field.max ?? field.value + 10;
    const lo = field.min ?? 0;
    const step = Math.max(1, Math.round((hi - lo) / 4));
    return field.value + step <= hi ? field.value + step : Math.max(lo, field.value - step);
  }
  if (field.kind === 'pick') {
    const opts = (field.options || []).filter((o) => o !== field.value);
    return opts.length ? opts[Math.floor(opts.length / 2)] : null;
  }
  if (field.kind === 'color') return field.value === '#ff00ff' ? '#00ff00' : '#ff00ff';
  return null;
}

const tree = defaults();
const held = GROUPS.flatMap((g) => ENABLE[g] || []);
const trials = [];
for (const g of GROUPS) {
  for (const [k, f] of Object.entries(tree[g]?.fields || {})) {
    const v = other(f);
    if (v === null || v === undefined) continue;
    if (held.some(([p]) => p === `${g}.${k}`)) continue;      // held on for the sweep
    trials.push([`${g}.${k}`, v]);
  }
}
console.log(`${trials.length} controls across ${GROUPS.join(', ')}  (${TF} ${DATE}, tick ${TICK})`);
if (held.length) console.log(`holding on: ${held.map(([p, v]) => `${p}=${v}`).join(', ')}`);
console.log('');

const browser = await chromium.launch({ executablePath: findChromium() });
async function shot(patch) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.addInitScript(([p, date, flags, tf, tick]) => {
    try {
      for (const f of flags) localStorage.setItem(f, '1');
      const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
      const set = (path, v) => {
        const a = path.split('.');
        let o = s;
        for (const k of a.slice(0, -1)) o = (o[k] = o[k] || {});
        o[a[a.length - 1]] = v;
      };
      for (const [k, v] of p) set(k, v);
      localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
        tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: tf, tick, date, followNow: false }],
        active: 0,
      }));
    } catch { /* a fresh profile has nothing stored yet */ }
  }, [patch, DATE, FLAGS, TF, TICK]);
  await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const buf = await page.screenshot();
  await page.close();
  return buf.toString('base64');
}

const base = await shot(held);
const dead = [];
for (const [path, value] of trials) {
  const shown = await shot([...held, [path, value]]);
  const same = shown === base;
  if (same) dead.push(`${path} -> ${JSON.stringify(value)}`);
  console.log(`${same ? ' DEAD ' : '  ok  '}${path.padEnd(34)} -> ${JSON.stringify(value)}`);
}
console.log(dead.length
  ? `\n${dead.length} changed no pixel - read each against the list above before believing it:\n  ${dead.join('\n  ')}`
  : '\nevery control changed the picture');
await browser.close();
