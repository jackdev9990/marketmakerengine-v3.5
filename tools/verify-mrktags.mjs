/* Auto-marker tags: nothing vanishes on a hard zoom, and no line has a hole with nothing in it.
 *
 * The report was "the markers glitch - two at the same place delete for some reason, the dash line
 * gets detached, and some are missing a label, it's just a dashed line". Three symptoms, two bugs:
 *
 *   - a tag that could not find a clear row was DROPPED, so squashing the price axis silently
 *     deleted names off the chart while their lines stayed;
 *   - the gap a tag cuts in its own line was measured BEFORE the tag was placed, so a tag that
 *     then moved - or was dropped - left its gap behind: a line with a bite out of it and no
 *     label in the bite.
 *
 * Neither is visible in a screenshot of a quiet chart, which is why they shipped. This gate draws
 * the same set of levels at nine vertical scales, from comfortable to squashed past legibility,
 * and asserts three things at every one of them:
 *
 *   1. EVERY NAME IS STILL ACCOUNTED FOR. Never simply absent.
 *   2. EVERY GAP IN A LINE HAS A TAG IN IT. A break in a level's line must be covered by a box
 *      that was actually drawn at that height.
 *   3. NO PLATE SPELLS TWO LEVELS. Crowding is answered by moving a plate, or by letting one sit
 *      over another - never by folding two names into one label, which was the third bug: it
 *      kept the information and lost the thing the information is for.
 *
 *   node tools/verify-mrktags.mjs
 */

import { periodLevels } from '../web/lib/levels.js';
import { drawMarkers, buildMarkerConfig, isUnsupported, roundTo } from '../web/lib/markers.js';
import { defaults, v } from '../web/lib/settings.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* ------------------------------------------------------------------ the tape */
const bars = [];
let t = Date.UTC(2026, 5, 1);
let px = 64000;
for (let i = 0; i < 900; i++) {
  px += Math.sin(i / 11) * 40;
  const cells = [];
  for (let k = -4; k <= 4; k++) {
    cells.push({
      price: Math.round((px + k * 10) / 10) * 10,
      bidVol: 100 + k * 3,
      askVol: 120 - k * 2,
      trades: 5,
    });
  }
  cells.sort((a, b) => b.price - a.price);
  bars.push({
    timeStart: t, open: px, close: px + 3, high: cells[0].price + 10, low: cells[8].price,
    delta: 5, cells,
  });
  t += 3_600_000;
}

/* A canvas that remembers what it was asked to draw: stroked runs, boxes and text. Widths are a
   flat 7 points a character, which is all the geometry below needs and is what the renderer will
   measure through the same stub. */
const CHAR = 7;
function recorder() {
  const out = { lines: [], boxes: [], texts: [] };
  let dashed = false;
  let path = [];
  let pen = null;
  const ctx = {
    measureText: (s) => ({ width: String(s).length * CHAR, actualBoundingBoxAscent: 7 }),
    setLineDash(d) { dashed = !!(d && d.length); },
    beginPath() { path = []; pen = null; },
    moveTo(x, y) { pen = [x, y]; },
    lineTo(x, y) { if (pen) path.push([pen[0], pen[1], x, y]); pen = [x, y]; },
    arcTo() {},
    closePath() {},
    rect(x, y, w, h) { out.boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h }); },
    fillRect(x, y, w, h) { out.boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h }); },
    stroke() {
      for (const [x1, y1, x2, y2] of path) {
        if (Math.abs(y1 - y2) < 0.01) out.lines.push({ y: y1, x0: Math.min(x1, x2), x1: Math.max(x1, x2), dashed });
      }
      path = [];
    },
    fill() {},
    fillText(s, x, y) { out.texts.push({ text: String(s), x, y, w: String(s).length * CHAR }); },
  };
  for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'globalAlpha']) {
    ctx[k] = '';
  }
  return { ctx, out };
}

/* ---------------------------------------------------------------- the config */
const S = defaults();
const cfg = (p) => v(S, p);
const GROUPS = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
const LEVELS = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
for (const g of GROUPS) {
  S[g].fields.enable.value = true;
  S[g].fields.labels.value = true;
  S[g].fields.lines.value = true;
  S[g].fields.dashed.value = true;
  S[g].fields.labelsBordered.value = true;
  for (const l of LEVELS) S[g].fields[l].value = true;
}
const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
mcfg.rounded = false;               // so a bordered tag reports its rect() rather than four arcs
const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, rawPoc: mcfg.rawPoc });

/* Every level's own name, so a drawn tag can be told from a drawn price. */
const NAMES = new Set(levels.map((l) => l.label));

const H = 700;
const yAt = (span) => (p) => H / 2 - ((p - 64000) / span) * H;

/* How many names the chart is being ASKED for at this scale. Squash the axis far enough and
   levels leave the window entirely - that is not a dropped name, it is a level that is no longer
   on screen - so the count to hold against is the one taken through the renderer's own rules. */
function asked(span) {
  const yOf = yAt(span);
  let n = 0;
  for (const l of levels) {
    const P = mcfg.periods[l.prefix];
    if (!P || !P.enable || !P.levels[l.level] || !P.labels) continue;
    if (isUnsupported(l)) continue;
    const y = yOf(l.exact ? l.price : roundTo(l.price, P.tickStep));
    if (!Number.isFinite(y) || y < -2 || y > H + 2) continue;
    n++;
  }
  return n;
}

function draw(span) {
  /* `span` is how many dollars the pane covers: small means squashed, which is what hard zoom
     does to a set of levels that are two dollars apart. */
  const geom = {
    yOf: yAt(span),
    barsW: 1200,
    plotW: 1200,
    clipTop: 0,
    clipBottom: H,
    dpr: 1.5,
    reserved: [],
  };
  const { ctx, out } = recorder();
  drawMarkers(ctx, levels, geom, mcfg);
  return out;
}

/** Names printed, counting a "+3" as three of them. */
function accounted(out) {
  let n = 0;
  for (const t of out.texts) {
    const plus = /^\+(\d+)$/.exec(t.text);
    if (plus) { n += Number(plus[1]); continue; }
    if (NAMES.has(t.text)) n++;
  }
  return n;
}

/* At a comfortable scale nothing collides: this is how many names there are to keep. */
const wide = draw(60000);
const total = accounted(wide);
check('the comfortable chart draws every name it has', total > 20, `${total} names`);

for (const span of [40000, 20000, 8000, 4000, 2000, 900, 400, 150]) {
  const out = draw(span);

  /* 1. NOTHING VANISHES. */
  const want = asked(span);
  const n = accounted(out);
  check(`${String(span).padStart(5)}$ of price: every name on screen is still accounted for`,
    n === want, `${n} of ${want} - ${want - n} name(s) dropped off the chart`);

  /* 2. EVERY GAP HAS A TAG IN IT. Runs at the same height are one line; the holes between them
     must each be covered by a box drawn at that height. */
  const byY = new Map();
  for (const l of out.lines) {
    const key = Math.round(l.y * 2) / 2;
    const at = byY.get(key) || [];
    at.push(l);
    byY.set(key, at);
  }
  let orphans = 0;
  let worst = null;
  for (const [y, runs] of byY) {
    runs.sort((a, b) => a.x0 - b.x0);
    for (let i = 1; i < runs.length; i++) {
      const g0 = runs[i - 1].x1;
      const g1 = runs[i].x0;
      if (g1 - g0 < 2) continue;
      const covered = out.boxes.some((b) => y > b.y0 - 1 && y < b.y1 + 1 && b.x0 <= g0 + 2 && b.x1 >= g1 - 2);
      if (!covered) { orphans++; worst = `${(g1 - g0).toFixed(0)}pt hole at y=${y.toFixed(1)}`; }
    }
  }
  check(`${String(span).padStart(5)}$ of price: no line has a hole with nothing in it`,
    orphans === 0, `${orphans} orphan gap(s), e.g. ${worst}`);

  /* 3. NO PLATE EVER SPELLS TWO LEVELS.
     The separator is drawn as its own call, so a merge is exactly the case where the text to its
     left and the text to its right are both NAMES. A name beside its own price is the one pairing
     allowed - that is one level said two ways. */
  const isPrice = (t) => /^[\d,.]+$/.test(t);
  let merged = 0;
  let sample = null;
  const seps = out.texts.filter((t) => t.text.trim() === '·');
  for (const sep of seps) {
    const row = out.texts.filter((t) => Math.abs(t.y - sep.y) < 0.5 && t.text.trim() !== '·');
    const left = row.filter((t) => t.x + t.w <= sep.x + 0.5).sort((a, b) => b.x - a.x)[0];
    const right = row.filter((t) => t.x >= sep.x + sep.w - 0.5).sort((a, b) => a.x - b.x)[0];
    if (left && right && !isPrice(left.text) && !isPrice(right.text)) {
      merged++;
      sample = `${left.text} . ${right.text}`;
    }
  }
  check(`${String(span).padStart(5)}$ of price: no plate spells two levels`,
    merged === 0, `${merged} merged plate(s), e.g. ${sample}`);

  /* ...and the count says the same thing from the other side: one plate per name drawn. Fewer
     plates than names is a merge however it was spelled; more is a plate with nothing in it. */
  const names = out.texts.filter((t) => t.text.trim() !== '·' && !isPrice(t.text)).length;
  check(`${String(span).padStart(5)}$ of price: one plate per level, no more and no fewer`,
    out.boxes.length === names, `${out.boxes.length} plates for ${names} names`);
}

/* AND CROWDING IS ANSWERED BY MOVING, NOT BY DELETING. Squashed past legibility the levels that
   are still on screen each still hold a plate - the same count as the names drawn - which is the
   claim the per-scale checks above make at every one of nine vertical scales. */

/* ---------------------------------------------------------------- the number

   A level's price is spelled the way the AXIS spells it. markers.js used to carry its own rule -
   `price >= 1000 ? 0 : 2` - which is the one the price axis threw out, so the same level read
   77,357 on the chart and 77,357.2 on the scale two inches beside it. */
for (const g of GROUPS) S[g].fields.prices.value = true;
const dpCfg = buildMarkerConfig(cfg, 10, 'monospace', undefined, 2);
dpCfg.rounded = false;
{
  const { ctx, out } = recorder();
  drawMarkers(ctx, levels, {
    yOf: yAt(60000), barsW: 1200, plotW: 1200, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [],
  }, dpCfg);
  const numbers = out.texts.map((t) => t.text).filter((t) => /^[\d,]+(\.\d+)?$/.test(t));
  check("prices are spelled at the axis's decimal count, not at one of this file's own",
    numbers.length > 0 && numbers.every((t) => /\.\d{2}$/.test(t)),
    `${numbers.slice(0, 6).join(' ')} - wanted two decimals on every one`);
}

console.log(`\n${failed ? `${failed} FAILING` : 'auto-marker tags survive the zoom: nothing dropped, no empty gaps'}`);
process.exitCode = failed ? 1 : 0;
