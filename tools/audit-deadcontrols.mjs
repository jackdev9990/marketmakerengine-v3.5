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
 * It has found five real ones so far: a delta divergence detector that read past the last bar (33%
 * of right edges, and it took the frame with it), a period colour that no level followed, three "Use Raw POC"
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
  /* showDeltaDivergence is held on so the rows UNDER it are exercised. Sweeping one control at a
     time can only ever find a switch that is dead on its own; the divergence crash needed the
     detector on AND repaint off, and neither half does anything alone. Any second switch that
     gates a block of rows belongs here for the same reason. */
  dbars: [['dbars.show', true], ['dbars.showDeltaDivergence', true]],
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

/* HOLD THE GROUP'S OWN MASTER ON, ALWAYS. Nearly every feature here ships off, so a sweep that
   does not turn the feature on reports every one of its rows as dead - forty-odd lines of DEAD for a
   VWAP that was never drawn. That is not a finding, it is a misread waiting to happen, and it is far
   too easy to make by hand: ENABLE started as a hand-kept list, so the groups nobody had swept yet
   were simply missing from it and would have read as entirely dead. The master is discovered instead
   - a bool called show, enable or on - and ENABLE is left for the second switch a group needs on top
   of it, like the size filter or a text mode. */
const masterOf = (g) => Object.entries(tree[g]?.fields || {})
  .filter(([k, f]) => f.kind === 'bool' && /^(show|enable|on)$/.test(k) && f.value !== true)
  .map(([k]) => [`${g}.${k}`, true]);
const held = [];
for (const [k, v] of GROUPS.flatMap((g) => [...masterOf(g), ...(ENABLE[g] || [])])) {
  const at = held.findIndex(([h]) => h === k);   // ENABLE wins over the discovered master
  if (at >= 0) held[at] = [k, v]; else held.push([k, v]);
}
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

/* IT ALSO HAS TO LISTEN. Comparing pixels alone cannot tell a control that draws nothing from one
   that THREW: a dead frame is a different frame, so a crash reads as "ok" in the only column this
   audit prints. Delta divergence spent months indexing one bar past the end - the whole chart went
   with it, no candles, no axes - and a sweep of that group reported nothing at all.

   Being straight about what this catches, since a check believed to cover more than it does is how
   the last one got missed: it catches a control that throws ON ITS OWN, on the day and timeframe
   being swept. It would NOT have caught the divergence bug. That one needed two switches (the
   detector on AND repaint off, and neither half throws alone - hence ENABLE below), and it threw
   only when the bar three from the right edge happened to be a swing extreme, which is a third of
   right edges rather than all of them. Pixels plus console plus a unit gate over every shape; none
   of the three is enough by itself. */
const NL = String.fromCharCode(10);
const first = (t) => String(t).split(String.fromCharCode(10))[0].slice(0, 200);
async function shot(patch) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(first(e && e.message ? e.message : e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(first(m.text())); });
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
  return { png: buf.toString('base64'), errs: [...new Set(errs)] };
}

const base = await shot(held);
/* Errors the page already has at the shipped values are the ground, not this control's doing. */
const ground = new Set(base.errs);
if (ground.size) console.log(`(${ground.size} console error(s) present before any control is touched)
`);
const dead = [];
const broke = [];
for (const [path, value] of trials) {
  const shown = await shot([...held, [path, value]]);
  const same = shown.png === base.png;
  const raised = shown.errs.filter((e) => !ground.has(e));
  if (same) dead.push(`${path} -> ${JSON.stringify(value)}`);
  if (raised.length) broke.push(`${path} -> ${JSON.stringify(value)}: ${raised[0]}`);
  const mark = raised.length ? 'THREW' : same ? ' DEAD ' : '  ok  ';
  console.log(`${mark}${path.padEnd(34)} -> ${JSON.stringify(value)}${raised.length ? `
        ${raised.join(NL + "        ")}` : ''}`);
}
if (broke.length) {
  console.log(`
${broke.length} control(s) RAISED AN ERROR. This is worse than a dead one:`);
  console.log(`  ${broke.join(NL + "  ")}`);
}
/* A GROUP THAT IS MOSTLY DEAD IS A SWEEP THAT WAS SET UP WRONG.
 *
 * Twenty-eight of forty VWAP rows read dead once, including its colour and its line width, and
 * the reason was the sweep and not the code: at a ten-dollar tick eight bars fill the screen, so
 * the day's VWAP was drawn a long way below the visible price range. Nothing about a line
 * nobody can see can change a pixel. Turning the feature on still moved pixels - it puts a row in
 * the legend - so even the master switch looked alive.
 *
 * The shape of that result is its own tell, and it is worth saying out loud rather than leaving
 * for the reader to notice: whole features do not rot in one go, but they do get swept on a
 * timeframe where they draw off-screen. The defaults (4h, tick 150) show a day.
 */
for (const g of GROUPS) {
  const of = trials.filter(([path]) => path.startsWith(`${g}.`)).length;
  const gone = dead.filter((d) => d.startsWith(`${g}.`)).length;
  if (of >= 6 && gone > of / 2) {
    console.log(`
READ ${g.toUpperCase()} AGAIN BEFORE BELIEVING IT: ${gone} of ${of} rows changed no pixel.`);
    console.log(`That shape usually means the feature drew outside the view, not that it is dead.`);
    console.log(`Check a still first: does ${g} appear at all at ${TF}, tick ${TICK}, on ${DATE}?`);
  }
}

console.log(dead.length
  ? `\n${dead.length} changed no pixel - read each against the list above before believing it:\n  ${dead.join('\n  ')}`
  : '\nevery control changed the picture');
await browser.close();
