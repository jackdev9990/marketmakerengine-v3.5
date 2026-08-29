/* The TPO gate.
 *
 * The smoke test proves the renderer does not throw down 320 combinations of its settings. This
 * proves the things that were actually WRONG, so they cannot come back quietly:
 *
 *   1. Blocks and letters are not alternatives. "Show TPO Letters" shipped as an either/or, so
 *      the default - letters on - drew a scatter of characters with no profile behind them. A
 *      market profile with no silhouette is not a market profile.
 *   2. A session that starts off-screen is drawn off-screen. Its x used to be clamped to zero, so
 *      every scrolled-past session piled into one column at the left margin.
 *   3. A profile that is off-screen keeps its labels off-screen too.
 *   4. The width stepper publishes hit rectangles when it is drawn and none when it is not - a
 *      control on a canvas that does not say where it is, is a picture of a control.
 *   5. One profile drawn at two different x positions differs by exactly that translation. This
 *      is what makes the chart overlay and the TPO Flow board the same renderer rather than two.
 *   6. Every day type the classifier can name is reachable, and each one says why.
 *
 * Run: npm run verify:tpo
 */
import { tpo } from '../web/lib/profile.js';
import { drawTpoSessions, drawProfile, buildTpoConfig, tpoControlHits, stepWidth } from '../web/lib/tpo-render.js';
import { readSession, nakedPocs, DAY_TYPES } from '../web/lib/tpo-analysis.js';
import { foldSessions, toggleMerge } from '../web/lib/tpo-merge.js';
import { sessionKeyOf } from '../web/lib/profile.js';
import { defaults, v, setV } from '../web/lib/settings.js';

let failures = 0;
const fail = (msg) => { failures++; console.log(`  FAIL  ${msg}`); };
const ok = (msg) => console.log(`  ok    ${msg}`);
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

/* ------------------------------------------------------------------ a recording context */

/** A 2D context that remembers what it was asked to do, so a test can ask what was drawn. */
function recorder() {
  const ops = [];
  const state = { font: '10px mono', textAlign: 'left', globalAlpha: 1 };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === 'canvas') return { width: 1400, height: 800 };
      if (k in state) return state[k];
      if (k === 'measureText') return (t) => ({ width: String(t).length * 6 });
      return (...a) => {
        for (const x of a) {
          if (typeof x === 'number' && !Number.isFinite(x)) {
            throw new Error(`non-finite argument to ${String(k)}: ${a.join(',')}`);
          }
        }
        ops.push({ op: String(k), args: a });
      };
    },
    set(_, k, val) { state[k] = val; return true; },
  });
  return { ctx, ops };
}

const count = (ops, name) => ops.filter((o) => o.op === name).length;

/* ------------------------------------------------------------------ fixture */

/* Two synthetic sessions of 30-minute bars with cells. Deliberately not random: a gate that
   changes what it tests between runs cannot tell a regression from the dice. */
function bars(days = 2, per = 48) {
  const out = [];
  let t = Date.UTC(2026, 7, 17, 0, 0);
  let px = 64000;
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < per; i++) {
      px += Math.sin((d * per + i) / 6) * 14 + ((i % 11 === 0) ? 26 : -3);
      const cells = [];
      for (let k = -5; k <= 5; k++) {
        const price = Math.round((px + k * 10) / 10) * 10;
        cells.push({
          price,
          bidVol: Math.abs(Math.sin(i + k)) * 800 + 4,
          askVol: Math.abs(Math.cos(i - k)) * 800 + 4,
          trades: 3 + (k + 5),
        });
      }
      cells.sort((a, b) => b.price - a.price);
      out.push({
        timeStart: t,
        open: px,
        close: px + 4,
        high: cells[0].price + 10,
        low: cells[cells.length - 1].price,
        volume: cells.reduce((s, c) => s + c.bidVol + c.askVol, 0),
        delta: 8,
        cells,
      });
      t += 30 * 60_000;
    }
  }
  return out;
}

const SRC = bars();
const MODEL = tpo(SRC, {
  periodMs: 30 * 60_000, splitBy: 'Session', tickSize: 10, ticksPerBar: 4, valueAreaPct: 0.68,
  singleMinRows: 1, buyTailMinRows: 1, sellTailMinRows: 1,
});

function geomFor(overrides = {}) {
  return {
    yOf: (p) => 800 - ((p - 63000) / 3000) * 800,
    barX: (i) => i * 6 + 3,
    barW: 6,
    barsW: 1200,
    tick: 10,
    clipTop: 0,
    clipBottom: 800,
    left: 0,
    legendH: 40,
    legendW: 200,
    ...overrides,
  };
}

function cfgFor(patch = {}) {
  const S = defaults();
  for (const [path, value] of Object.entries(patch)) setV(S, path, value);
  return buildTpoConfig((p) => v(S, p), 'monospace');
}

/* ------------------------------------------------------------------ 1. blocks AND letters */

console.log('\nblocks and letters');
{
  /* The contract is not "some rectangles appear". It is that the letter switch does not touch
     the profile: exactly the same blocks are drawn either way, and the letters are added on top.
     Counting against a threshold would have passed the old either/or code the moment the fixture
     grew a stepper. */
  const withLetters = recorder();
  drawTpoSessions(withLetters.ctx, MODEL, geomFor(), cfgFor({ 'tpoBlocks.showLetters': true }));
  const noLetters = recorder();
  drawTpoSessions(noLetters.ctx, MODEL, geomFor(), cfgFor({ 'tpoBlocks.showLetters': false }));

  const onRects = count(withLetters.ops, 'fillRect');
  const offRects = count(noLetters.ops, 'fillRect');
  const glyphs = count(withLetters.ops, 'fillText');
  check(offRects > 10, `the profile is drawn as blocks (${offRects} rects)`);
  check(onRects === offRects,
    `turning letters on changes no block (${onRects} with, ${offRects} without)`);
  /* A GLYPH PER BLOCK, which is what "the letter goes on the block" means - and measured against
     the letters-off pass rather than against the rect count. It used to read `glyphs > rects`,
     and it passed by ONE: the tick-multiplier badge printed a string of its own, so 329 blocks
     came with 330 fillTexts. Take the badge off the canvas and the assertion failed with the
     letters working perfectly. A test that a badge can carry is not a test of the letters. */
  /* A LETTER SITS ON A BLOCK, and there is one for every block.
   *
   * This used to read `glyphs > rects`, and it passed by ONE: the tick-multiplier badge printed a
   * string of its own, so 329 blocks came with 330 fillTexts. Take that badge off the canvas -
   * which is furniture, and went - and the assertion failed with the letters working perfectly.
   * Counting is the wrong instrument anyway: a rect count includes the value-area wash and the
   * initial-balance area, and a text count includes the structure labels.
   *
   * So it is measured structurally: every single-character string the letter pass draws must have
   * a rectangle underneath it - its own block - and there must be one per block drawn. */
  const rects = withLetters.ops.filter((o) => o.op === 'fillRect')
    .map((o) => ({ x: o.args[0], y: o.args[1], w: o.args[2], h: o.args[3] }));
  const chars = withLetters.ops.filter((o) => o.op === 'fillText' && String(o.args[0]).length === 1);
  const orphan = chars.filter((c) => !rects.some((r) => c.args[1] >= r.x - 2 && c.args[1] <= r.x + r.w + 2
    && c.args[2] >= r.y - 1 && c.args[2] <= r.y + r.h + 3));
  check(chars.length > 100, `the letters are drawn (${chars.length} characters)`);
  check(orphan.length === 0,
    `and every one of them sits on a block (${orphan.length} floating)`);
  check(count(noLetters.ops, 'fillText') < glyphs, 'letters off draws fewer glyphs');

  const noFill = recorder();
  drawTpoSessions(noFill.ctx, MODEL, geomFor(),
    cfgFor({ 'tpoBlocks.colorMode': 'None', 'tpoBlocks.showLetters': true }));
  check(count(noFill.ops, 'fillText') > 50, 'colour mode None still draws letters');
}

/* ------------------------------------------------------------------ 1b. a distribution, not a box */

console.log('\na profile is grey, and the levels are the colour');
{
  /* MEASURED OFF THE REFERENCE, not chosen. tools/_palcmp.mjs over its own TPO screenshot
     (_tpo/ref/crop-tpo-panel.png) returns pure greys for every colour covering a profile -
     #303030 to #f0f0f0, zero saturation - and exactly one saturated entry anywhere in the
     region: the dark red of the POC line, on 0.3% of the pixels. The same measurement over ours
     came back with every single entry between 17% and 55%, because the value area was painted in
     the VWAP blue. That is what "it feels like it is made by AI" was: a chart tinted an accent
     colour, where every tool a reader knows is grey with one accent reserved for a level.

     So: the VALUE AREA is neutral, and so are the letters printed on it. Twenty counts of chroma
     is the line - the product's own inks sit at eleven and read as grey, the value-area blue this
     replaced was at a hundred and thirty.

     WHAT THIS DOES NOT SAY, since 2026-08-25: that every block must be grey. That was generalised
     from one captured screenshot whose config happened to be entirely grey, and his own install
     disproves it - he runs TPO Mono colour light grey INSIDE the value area and a blue OUTSIDE
     it, which is the two-tone profile in every screenshot of his TPO Flow. That blue is doing
     work: it separates in-value from out-of-value at a glance, at the extremes of the profile
     where the eye needs the boundary. The tint that was removed was on the value area ITSELF,
     pulling the eye to the middle of a distribution with a colour that meant nothing. One hue
     outside the value area is the reference; a hue on the value area is the bug. */
  const r = recorder();
  const cfg = cfgFor({ 'tpoBlocks.showLetters': false });
  drawTpoSessions(r.ctx, MODEL, geomFor(), cfg);
  /* CHROMA IN COUNTS, not saturation as a percentage. Relative saturation is meaningless at the
     ends of the range - #10141f is a near-black that reads as black, and calling it "48%
     saturated" because fifteen counts is half of thirty-one would fail a letter ink for being
     dark. The distance between the channels is what the eye sees as colour: eleven counts is the
     product's own cool grey, and the value-area blue this replaced was a hundred and thirty. */
  const sat = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;                       // rgba() washes and gradients are not blocks
    const n = parseInt(m[1], 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    return Math.max(...c) - Math.min(...c);
  };
  /* Every colour the BLOCK pass used. fillRect is the profile; the levels draw with stroke. */
  const blockInks = new Set();
  let ink = null;
  for (const op of r.ops) {
    if (op.op === 'fillStyle') ink = op.args[0];
  }
  /* The recorder proxies property SETS into state rather than ops, so the colours are read back
     from the config the renderer was handed - which is the thing under test anyway: what the
     shipped settings paint a profile in. */
  for (const key of ['monoColor', 'letterVaColor', 'letterOutsideVaColor']) {
    blockInks.add(cfg[key]);
  }
  const loud = [...blockInks].filter((c) => (sat(c) ?? 0) > 20);
  check(loud.length === 0,
    `the value area and its letters are neutral (${[...blockInks].map((c) => `${c} chroma ${sat(c)}`).join(', ')})`);
  /* And exactly ONE hue outside it, not a palette: two saturated block inks is a chart that has
     started decorating itself. */
  const outside = sat(cfg.outsideVaColor) ?? 0;
  check(outside <= 160,
    `outside the value area carries at most one restrained hue (chroma ${outside})`);
  /* AND A LETTER CAN BE READ ON THE BLOCK IT IS PRINTED ON.
   *
   * The two letter inks were chosen while both grounds were neutral - near-black read at 12.4:1
   * on the light value area and 5.6:1 on the mid grey outside it. The moment the ground outside
   * the value area became the reference install's blue, that same ink was 3.45:1: letters you
   * can see are there and cannot read, at six-pixel rows. Nothing in this file could see it,
   * because both inks were still neutral and the palette check passed.
   *
   * 4.5:1 is the ordinary small-text line. It is checked against the block, not against the
   * page, because a letter is printed on its block. */
  const lum = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
      .reduce((s2, c, k) => s2 + c * [0.2126, 0.7152, 0.0722][k], 0);
  };
  const contrast = (a, b) => {
    const l1 = lum(a);
    const l2 = lum(b);
    if (l1 == null || l2 == null) return null;
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  for (const [ground, letter, where] of [
    [cfg.monoColor, cfg.letterVaColor, 'inside the value area'],
    [cfg.outsideVaColor, cfg.letterOutsideVaColor, 'outside it'],
  ]) {
    const c = contrast(ground, letter);
    check(c != null && c >= 4.5,
      `a letter ${where} can be read on its own block (${letter} on ${ground}, ${c == null ? 'unmeasurable' : c.toFixed(2)}:1)`);
  }


  /* And a level still gets to be a colour, or the POC is a grey line among grey lines. */
  check((sat(cfg.timePocColor) ?? 0) > 60,
    `the POC keeps its accent (${cfg.timePocColor} chroma ${sat(cfg.timePocColor)})`);
  void ink;
}

console.log('\nthe shape survives the slot');
{
  /* THE ONE FACT A MARKET PROFILE CARRIES is that some prices held more time than others, and
   * the chart erased it. The cell was sized from the letter alone and every row was then clipped
   * to whatever fitted the slot - `cols = min(count, floor(room / cellW))` - so at twenty-five
   * sessions on screen, where a slot is about forty-five pixels and a cell was ten, EVERY row
   * came out four cells long. The busiest price and the thinnest tail drew the same rectangle.
   *
   * Two things are checked and both have to hold at once: the widest row is drawn at its full
   * count, and the rows differ from each other. A renderer that clips passes neither. */
  const s = MODEL.sessions[MODEL.sessions.length - 1];
  const tight = geomFor({ barX: (i) => i * 0.9, barW: 0.9, barsW: 1200 });
  const r = recorder();
  const cfg = cfgFor({ 'tpoBlocks.showLetters': false });
  drawProfile(r.ctx, s, tight, cfg, { x0: 10, nextX: 55, sessionColor: '#7aa2f7', font: 'monospace', marksCfg: cfg });
  /* Block rows only: the value-area wash and the structure marks are fillRects too, and they are
     as wide as the profile by design. A block row starts at the profile's own left edge. */
  const widths = r.ops.filter((o) => o.op === 'fillRect' && Math.abs(o.args[0] - 10) < 0.001)
    .map((o) => o.args[2]);
  const widest = Math.max(...widths);
  const distinct = new Set(widths.map((w) => Math.round(w * 100))).size;
  const cellW = widest / s.maxCount;
  check(widest <= 46 && widest > 20,
    `the widest row fills the slot without overflowing it (${widest.toFixed(1)}px of 45)`);
  check(distinct > 3,
    `the rows are different lengths, which is the distribution (${distinct} distinct widths)`);
  /* And no row is truncated: the widest row IS maxCount cells, so every other row is its own
     count of the same cell. Measured as a ratio because the cell is a fraction of a pixel here. */
  const shortest = Math.min(...widths);
  check(Math.round(shortest / cellW) >= 1 && Math.round(widest / cellW) === s.maxCount,
    `the widest row is all ${s.maxCount} of its TPOs, not the handful that fitted`);
}

/* ------------------------------------------------------------------ 2. off-screen sessions */

console.log('\noff-screen sessions');
{
  /* barX puts session 0 far to the left of the pane. Its blocks must be drawn at negative x -
     the caller clips - and must NOT share a column with session 1. */
  const g = geomFor({ barX: (i) => i * 6 - 700 });
  const r = recorder();
  drawTpoSessions(r.ctx, MODEL, g, cfgFor({ 'tpoBlocks.showLetters': false }));
  const xs = r.ops.filter((o) => o.op === 'fillRect').map((o) => o.args[0]);
  check(xs.some((x) => x < 0), 'a session that began before the viewport is drawn off the left edge');
  const clampedToZero = xs.filter((x) => x === 0).length;
  check(clampedToZero === 0, `no column is clamped to x=0 (${clampedToZero} were)`);
}

/* ------------------------------------------------------------------ 3. labels follow the profile */

console.log('\nlabels');
{
  /* Every session pushed well past the right edge: nothing about them should be printed. */
  const g = geomFor({ barX: () => 5000 });
  const r = recorder();
  /* The badge and the stepper are chrome for the whole layer, not labels on a session, so they
     are switched off here - otherwise this measures them instead of what it is asking about. */
  drawTpoSessions(r.ctx, MODEL, g, cfgFor({
    'tpoMp.show': true, 'tpoMp2.show': true,
    'tpoSet.showTicksMultTop': false, 'tpoSet.showWidthMultChart': false,
  }));
  const inPane = r.ops.filter((o) => o.op === 'fillText')
    .filter((o) => o.args[1] >= 0 && o.args[1] <= 1200);
  check(inPane.length === 0,
    `a profile drawn past the right edge prints no labels inside the pane (${inPane.length} did)`);
}

/* ------------------------------------------------------------------ 3b. captions fit or go */

console.log('\ncaption crowding');
{
  /* Sessions packed six pixels apart: the three-line caption is far wider than the gap to the
     next profile, so none of them may print. This is the wall-of-text failure the open-interest
     readings had, in the other renderer. */
  /* barX is per BAR and the fixture puts 48 bars in a session, so this is a session every 29
     pixels - which is what twenty-five days on a laptop actually looks like. */
  const tight = geomFor({ barX: (i) => i * 0.6, barW: 0.6 });
  const r = recorder();
  drawTpoSessions(r.ctx, MODEL, tight, cfgFor({
    'tpoMp2.show': true, 'tpoSet.showTicksMultTop': false, 'tpoSet.showWidthMultChart': false,
    'tpoBlocks.showLetters': false,
  }));
  const captions = r.ops.filter((o) => o.op === 'fillText' && /POC|TPOs|ACR/.test(String(o.args[0])));
  /* The NEWEST profile keeps its caption however tight the board is, and that is correct: there
     is no next profile to its right, so it has the rest of the pane and nothing to collide with.
     Every profile behind it goes quiet. Three lines is one caption. */
  check(captions.length <= 3,
    `only the newest profile captions when they are 29 pixels apart (${captions.length} lines)`);

  /* The same sessions given a whole screen each: now they must. */
  const roomy = geomFor({ barX: (i) => i * 600 + 20, barW: 6, barsW: 2000 });
  const r2 = recorder();
  drawTpoSessions(r2.ctx, MODEL, roomy, cfgFor({
    'tpoMp2.show': true, 'tpoSet.showTicksMultTop': false, 'tpoSet.showWidthMultChart': false,
    'tpoBlocks.showLetters': false,
  }));
  const cap2 = r2.ops.filter((o) => o.op === 'fillText' && /POC|TPOs|ACR/.test(String(o.args[0])));
  check(cap2.length > 0, `the same caption prints when there is room (${cap2.length} lines)`);
}

/* ------------------------------------------------------------------ 3c. naked means naked */

console.log('\nnaked extends');
{
  /* Seven controls are named "Naked, Extend to Price". The first session's POC is traded through
     again by the second, so its ray must stop THERE - not at the next profile, and not at the
     right edge. */
  const s0 = MODEL.sessions[0];
  const back = s0.touchAfter(s0.poc);
  check(back > s0.lastIndex,
    `the model finds where a level is traded back through (bar ${back} after ${s0.lastIndex})`);

  const g = geomFor();
  const r = recorder();
  drawTpoSessions(r.ctx, MODEL, g, cfgFor({
    'tpoPoc.timePocRay': true, 'tpoPoc.raysNakedToAxis': false,
    'tpoBlocks.showLetters': false, 'tpoSet.showWidthMultChart': false,
  }));
  /* The POC ray is a stroked horizontal line at the POC's y. Find its right end. */
  const y = Math.round(g.yOf(s0.poc + s0.rowTick / 2)) + 0.5;
  const ends = r.ops.filter((o) => o.op === 'lineTo' && Math.abs(o.args[1] - y) < 0.51)
    .map((o) => o.args[0]);
  check(ends.length > 0, 'the POC ray is drawn');
  const stop = Math.max(...ends);
  check(stop < g.barsW - 1,
    `it stops short of the right edge (${stop.toFixed(0)} of ${g.barsW})`);
  check(Math.abs(stop - g.barX(back)) < 1.5,
    `it stops where price came back (${stop.toFixed(0)} vs bar ${back} at ${g.barX(back)})`);

  /* And the axis option overrides all of that, which is what it says on it. */
  const r2 = recorder();
  drawTpoSessions(r2.ctx, MODEL, g, cfgFor({
    'tpoPoc.timePocRay': true, 'tpoPoc.raysNakedToAxis': true,
    'tpoBlocks.showLetters': false, 'tpoSet.showWidthMultChart': false,
  }));
  const ends2 = r2.ops.filter((o) => o.op === 'lineTo' && Math.abs(o.args[1] - y) < 0.51)
    .map((o) => o.args[0]);
  check(Math.max(...ends2) === g.barsW, 'Rays Naked, Extend to Axis runs to the axis regardless');
}

/* ------------------------------------------------------------------ 3d. the price column */

console.log('\nprice statistics column');
{
  /* Tall rows: the column prints, to the LEFT of the profile. */
  const tall = geomFor({ yOf: (p2) => 800 - ((p2 - 64200) / 700) * 800 });
  const r = recorder();
  drawTpoSessions(r.ctx, MODEL, tall, cfgFor({
    'tpoIb.priceStats': true, 'tpoIb.priceStatsFormat': 'TPO (Volume)',
    'tpoBlocks.showLetters': false, 'tpoSet.showWidthMultChart': false,
    'tpoSet.showTicksMultTop': false,
  }));
  const off = recorder();
  drawTpoSessions(off.ctx, MODEL, tall, cfgFor({
    'tpoIb.priceStats': false, 'tpoBlocks.showLetters': false,
    'tpoSet.showWidthMultChart': false, 'tpoSet.showTicksMultTop': false,
  }));
  /* Identified by DIFFERENCE, not by a regex over the strings: everything else about the two
     runs is the same, so whatever the first drew and the second did not is the column. */
  const added = count(r.ops, 'fillText') - count(off.ops, 'fillText');
  check(added > 0, `switching it on adds a figure per row (${added})`);

  /* And each goes to the LEFT of ITS OWN profile, which is where the control's label says. */
  const edges = new Set(MODEL.sessions.map((sn) => tall.barX(sn.firstIndex) - tall.barW / 2));
  const onXs = r.ops.filter((o) => o.op === 'fillText').map((o) => o.args[1]);
  const offXs = new Set(off.ops.filter((o) => o.op === 'fillText').map((o) => o.args[1]));
  const newXs = onXs.filter((x) => !offXs.has(x));
  const leftOfSome = newXs.every((x) => [...edges].some((e) => x < e + 0.001 && x > e - 40));
  check(newXs.length > 0 && leftOfSome,
    `each sits just left of its own profile (${newXs.length} figures)`);
}

/* ------------------------------------------------------------------ 4. the width stepper */

console.log('\nwidth stepper');
{
  /* The layer publishes one target per PROFILE as well now, so the stepper's three are picked
     out by their actions rather than by counting the whole list. */
  const stepperOnly = () => tpoControlHits().filter((h) => h.act !== 'session');
  const on = recorder();
  drawTpoSessions(on.ctx, MODEL, geomFor(), cfgFor({ 'tpoSet.showWidthMultChart': true }));
  const hits = stepperOnly();
  check(hits.length === 3, `the stepper publishes three targets (${hits.length})`);
  check(hits.every((h) => h.w > 0 && h.h > 0 && h.act), 'each target has a size and an action');

  const sessionHits = tpoControlHits().filter((h) => h.act === 'session');
  check(sessionHits.length === MODEL.sessions.length,
    `and one target per profile (${sessionHits.length} of ${MODEL.sessions.length})`);
  check(sessionHits.every((h) => Number.isFinite(h.key) && h.w > 0 && h.h > 0),
    'each profile target names its session and has a size');

  const off = recorder();
  drawTpoSessions(off.ctx, MODEL, geomFor(), cfgFor({ 'tpoSet.showWidthMultChart': false }));
  check(stepperOnly().length === 0, 'no stepper, no stepper targets');

  check(stepWidth(1, 1) > 1 && stepWidth(1, -1) < 1, 'the stepper steps both ways');
  check(stepWidth(0.25, -1) === 0.25, 'the stepper stops at the bottom of its ladder');
  check(stepWidth(10, 1) === 10, 'the stepper stops at the top of its ladder');
}

/* ------------------------------------------------------------------ 5. one renderer, two surfaces */

console.log('\ndrawProfile is the seam');
{
  const s = MODEL.sessions[0];
  const cfg = cfgFor({ 'tpoBlocks.showLetters': false });
  const a = recorder();
  drawProfile(a.ctx, s, geomFor(), cfg, { x0: 100, nextX: 400, sessionColor: '#7aa2f7', font: 'monospace', marksCfg: cfg });
  const b = recorder();
  drawProfile(b.ctx, s, geomFor(), cfg, { x0: 340, nextX: 640, sessionColor: '#7aa2f7', font: 'monospace', marksCfg: cfg });

  const ax = a.ops.filter((o) => o.op === 'fillRect').map((o) => o.args[0]);
  const bx = b.ops.filter((o) => o.op === 'fillRect').map((o) => o.args[0]);
  check(ax.length > 0 && ax.length === bx.length,
    `the same session draws the same number of blocks at either x (${ax.length} vs ${bx.length})`);
  const shifted = ax.every((x, i) => Math.abs((bx[i] - x) - 240) < 0.001);
  check(shifted, 'the second drawing is the first, translated by exactly the column offset');
}

/* ------------------------------------------------------------------ 6. the classifier */

console.log('\nday types');
{
  const reads = MODEL.sessions.map(readSession);
  check(reads.every((r) => DAY_TYPES.includes(r.type)),
    'every verdict is one of the named day types');
  check(reads.every((r) => typeof r.why === 'string' && r.why.length > 0),
    'every verdict says why');
  check(reads.every((r) => Number.isFinite(r.closeAt) && r.closeAt >= -0.001 && r.closeAt <= 1.001),
    'the close sits inside the range it is measured against');

  /* Synthetic sessions that must land on a given verdict. The point is not that these three are
     the whole space - it is that the rules are reachable and separable. */
  const synth = (ibLo, ibHi, lo, hi, close) => ({
    stats: { high: hi, low: lo, rotation: 0 },
    ib: { low: ibLo, high: ibHi },
    bars: [{ open: (lo + hi) / 2, close }],
    periods: [{ open: (lo + hi) / 2, close, high: hi, low: lo }],
    singlePrints: [],
    rows: [{ price: lo, count: 1 }],
    vah: hi, val: lo, poc: (lo + hi) / 2, rowTick: 1,
  });
  const trend = readSession(synth(100, 110, 100, 200, 199));
  check(trend.type === 'Trend', `a small IB with a one-sided run that closed on its high is a Trend day (got ${trend.type})`);
  const normal = readSession(synth(100, 195, 100, 200, 150));
  check(normal.type === 'Normal', `an IB that held the whole range is a Normal day (got ${normal.type})`);
  const neutral = readSession(synth(130, 170, 100, 200, 150));
  check(neutral.type === 'Neutral', `extension both ways closing mid-range is Neutral (got ${neutral.type})`);
  const neutralX = readSession(synth(130, 170, 100, 200, 199));
  check(neutralX.type === 'Neutral Extreme', `the same day closing on its high is Neutral Extreme (got ${neutralX.type})`);
}

/* ------------------------------------------------------------------ 6b. merging */

console.log('\nmerged profiles');
{
  const twoDays = [{ a: MODEL.sessions[0].key, b: MODEL.sessions[1].key }];
  const folded = foldSessions(MODEL.sessions, SRC, MODEL.opts, twoDays);
  check(folded.length === 1 && folded[0].merged,
    `two sessions fold into one composite (${folded.length} groups)`);

  const c = folded[0].session;
  check(c.firstIndex === MODEL.sessions[0].firstIndex && c.lastIndex === MODEL.sessions[1].lastIndex,
    'the composite reports ABSOLUTE bar indices, not the slice it was built from');
  check(c.stats.high === Math.max(MODEL.sessions[0].stats.high, MODEL.sessions[1].stats.high)
    && c.stats.low === Math.min(MODEL.sessions[0].stats.low, MODEL.sessions[1].stats.low),
    'it spans both sessions');
  check(c.stats.periods >= MODEL.sessions[0].stats.periods, 'it carries both sessions of periods');
  check(c.key === MODEL.sessions[0].key && c.keyTo === MODEL.sessions[1].key,
    'it names the range it covers');
  /* Inside its own range the answer is always "in here somewhere", which is never what a naked
     level means - so touchAfter has to look past the composite's own last bar. */
  check(c.touchAfter(c.poc) === -1 || c.touchAfter(c.poc) > c.lastIndex,
    'touchAfter looks past the composite, not inside it');

  check(foldSessions(MODEL.sessions, SRC, MODEL.opts, []).every((g) => !g.merged),
    'no merges, no composites');
  /* A merge naming a session that is not on the board is kept in the store and simply not folded:
     scrolling back to it must bring it back. */
  check(foldSessions(MODEL.sessions, SRC, MODEL.opts, [{ a: 1, b: 2 }]).every((g) => !g.merged),
    'a merge whose ends are not loaded folds nothing and throws nothing');

  const t1 = toggleMerge([], 10, 20);
  check(t1.length === 1 && t1[0].a === 10 && t1[0].b === 20, 'toggle adds the range, low end first');
  check(toggleMerge(t1, 20, 10).length === 0, 'toggling the same range either way round removes it');
  check(toggleMerge([], 10, 10).length === 0, 'a session cannot be merged with itself');
}

/* ------------------------------------------------------------------ 6c. one definition of a day */

console.log('\nwhere the day starts');
{
  /* Session CVD, the VWAP anchor, the TPO split and the chart's vertical session marks all have
     to agree about this, and they only agree if they call the same function. The marks used to
     compute their own floor(t / 86400000) - which is sessionKeyOf with the offset thrown away. */
  const DAY = 86_400_000;
  /* Each preset with the offset it has IN AUGUST, which is when this fixture lives. The old model
     held these numbers all year and was therefore wrong from October to March; the point of
     checking them here is that the zone-aware key still agrees with them in the half of the year
     they were right for. verify:sessiontime is where the other half is checked. */
  const PRESETS = [['Default UTC', 0], ['Hong Kong HKEX', 2], ['London LSE', 7], ['NASDAQ USA', 13.5]];
  for (const [name, offH] of PRESETS) {
    const off = offH * 3_600_000;
    let boundaries = 0;
    let disagreements = 0;
    /* Four days at ten-minute steps, which lands on every boundary any of these offsets has. */
    const from = Date.UTC(2026, 7, 17, 0, 0);
    for (let t = from; t < from + 4 * DAY; t += 600_000) {
      const prev = t - 600_000;
      const keyed = sessionKeyOf(t, 'Session', name) !== sessionKeyOf(prev, 'Session', name);
      const naive = Math.floor((t - off) / DAY) !== Math.floor((prev - off) / DAY);
      if (keyed) boundaries++;
      if (keyed !== naive) disagreements++;
    }
    check(boundaries === 4, `${name}: four days is four boundaries (${boundaries})`);
    check(disagreements === 0,
      `${name}: the key changes exactly where its August day does (${disagreements} apart)`);
  }
  /* And the session must actually MOVE the boundary, or none of this matters. */
  const noon = Date.UTC(2026, 7, 18, 12, 0);
  check(sessionKeyOf(noon, 'Session', 'Default UTC') !== sessionKeyOf(noon, 'Session', 'NASDAQ USA'),
    'a NASDAQ session and a UTC day are not the same day at noon');
}

/* ------------------------------------------------------------------ 7. naked POCs */

console.log('\nnaked POCs');
{
  const nk = nakedPocs(MODEL.sessions);
  check(nk.size === MODEL.sessions.length, 'every session gets a verdict');
  const last = nk.get(MODEL.sessions.length - 1);
  check(last && last.naked === true, 'the newest session can never have been tested by a later one');
  for (const [i, info] of nk) {
    if (info.naked) continue;
    const poc = MODEL.sessions[i].poc;
    const by = MODEL.sessions[info.testedBy];
    if (!(poc <= by.stats.high && poc >= by.stats.low)) {
      fail(`session ${i} says it was tested by ${info.testedBy}, whose range does not contain its POC`);
    }
  }
  ok('every "tested" verdict names a session whose range contains the POC');
}

console.log(`\n${failures ? `${failures} FAILING` : 'TPO contract holds'}`);
process.exitCode = failures ? 1 : 0;
