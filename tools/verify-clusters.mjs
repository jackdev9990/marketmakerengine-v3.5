/* The cluster grid, checked against the six ways it was actually wrong.
 *
 * "The clusters look glitchy and AI-generated" was one report covering six separate defects, and
 * every one of them was invisible to the existing render check - which only asks whether a mode
 * drew ANYTHING. A mode can draw thousands of operations and still be a column of grey slabs, a
 * row of two-pixel stubs, or a pixel-for-pixel copy of the mode above it in the menu.
 *
 * So this records what reaches the canvas and asserts on it:
 *
 *   1. every fill is OPAQUE          - translucency over the ground is what made a dimmed pale
 *                                      cell composite to grey
 *   2. every row is on the INTEGER lattice, and adjacent rows share their boundary exactly
 *                                    - fractional heights are a soft seam under every row
 *   3. no two cluster modes draw the SAME picture
 *                                    - Volume Cluster was a copy of Delta Cluster and the two
 *                                      profile ladders were copies of each other
 *   4. a profile mode's busiest level FILLS its slot
 *                                    - scaling profile length by the shade basis made every
 *                                      candle a stub next to one loud print
 *   5. the heat ramp's low end follows the GROUND
 *                                    - a near-white low on a dark chart inverts the instrument
 *   6. the shade basis survives an OUTLIER
 *                                    - a maximum-based basis let one cascade flatten the screen
 *
 *   node tools/verify-clusters.mjs
 */
import {
  PALETTE, applyPalette, drawClusters, drawClusterText, shadeBasis, clusterBases, lowColor,
  rampColor, dimmed, groundOf, inkFor,
} from '../web/lib/draw.js';
import { CLUSTER_MODES, TEXT_MODES } from '../web/lib/settings.js';
import * as FB from '../web/lib/fallbacks.js';

/* A context that REMEMBERS. The render check counts operations; this one keeps them, because
   every question below is about what was drawn rather than how much. */
function recordCtx() {
  const c = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    fills: [], strokes: [],
    fillRect: (x, y, w, h) => c.fills.push({ x, y, w, h, color: c.fillStyle, alpha: c.globalAlpha }),
    strokeRect: (x, y, w, h) => c.strokes.push({ x, y, w, h, color: c.strokeStyle, alpha: c.globalAlpha }),
    fillText: () => {},
    stroke: () => {}, fill: () => {}, beginPath: () => {}, closePath: () => {},
    moveTo: () => {}, lineTo: () => {}, setLineDash: () => {},
    save: () => {}, restore: () => {}, clip: () => {}, rect: () => {}, arc: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    measureText: () => ({ width: 20 }),
  };
  return c;
}

/* A bar with a HEAVY TAIL, because that is the shape real tape has and the shape every one of
   these defects needed to show itself: one level an order of magnitude past the rest, a couple of
   one-sided levels, and a long quiet run. A flat synthetic bar hides all six. */
function makeBar(t, base) {
  const cells = [];
  for (let i = 0; i < 16; i++) {
    const price = base + (15 - i) * 10;
    const bidVol = i === 7 ? 480_000 : 300 + ((i * 137) % 4000);
    const askVol = i === 7 ? 520_000 : i === 3 ? 0 : 250 + ((i * 211) % 3800);
    cells.push({ price, bidVol, askVol, delta: askVol - bidVol, trades: 3 + (i % 5) });
  }
  const totalBid = cells.reduce((s, c) => s + c.bidVol, 0);
  const totalAsk = cells.reduce((s, c) => s + c.askVol, 0);
  return {
    timeStart: t, timeEnd: t + 900_000,
    open: base + 40, high: base + 150, low: base, close: base + 70,
    cells, totalBid, totalAsk,
    delta: totalAsk - totalBid, volume: totalBid + totalAsk, trades: 400,
    poc: cells[7].price, cvdClose: 0,
  };
}

const TICK = 10;
/* A deliberately fractional scale: 0.617 px per dollar puts nearly every row boundary between two
   pixels, which is the only condition under which the lattice bug is visible at all. */
const yOf = (p) => 620 - (p - 63_900) * 0.617;
const geom = { x: 40.37, w: 96, yOf, tick: TICK, cellH: 6.17, clipTop: 0, clipBottom: 900 };

const bars = Array.from({ length: 30 }, (_, i) => makeBar(1_700_000_000_000 + i * 900_000, 64_000 + i * 5));
const BAR = bars[12];

/* The settings the chart actually ships with, so the check is of the shipped product rather than
   of a configuration nobody runs. */
const baseCfg = {
  tintSteps: 20, tintStop: 95, calcMode: 'Volume based',
  barWidthMode: 'Current rotation', barWidthSensitivity: 3,
  autoLowColor: true, colorLow: '#e8e8e8',
  colorHighNeg: '#ef4444', colorHighPos: '#22c55e', volumeColor: '#3f74ee',
  boxBorderOpacity: 45,
  showVa: true, outsideVaOpacity: 60,
};
/* A value area that covers the middle only, so most of the bar is DIMMED - the state the grey
   slabs came from. */
const va = { high: BAR.cells[4].price, low: BAR.cells[11].price };

const failures = [];
const notes = [];
const fail = (what, why) => failures.push(`${what}: ${why}`);
const ok = (what, detail) => notes.push(`  ok  ${what.padEnd(46)} ${detail}`);

const basisFor = shadeBasis(bars, 'Adaptive', 0, 50);
const paint = (mode, cfg = {}) => {
  const ctx = recordCtx();
  drawClusters(ctx, BAR, { ...geom, va }, { ...baseCfg, ...cfg, clusterMode: mode }, basisFor);
  return ctx;
};

/* ------------------------------------------------------------------ 1. opacity */
{
  let bad = 0;
  for (const mode of CLUSTER_MODES) {
    if (mode === 'Void') continue;
    for (const f of paint(mode).fills) if (f.alpha < 0.999) bad++;
  }
  if (bad) {
    fail('opaque fills',
      `${bad} cluster fills were drawn translucent. Weight belongs in the COLOUR (dimmed()), not `
      + 'in globalAlpha: a pale fill composited over a dark ground is grey, and two rows sharing '
      + 'an edge blend twice along it.');
  } else ok('every cluster fill is opaque', 'weight is carried by the colour');
}

/* ------------------------------------------------------------------ 2. the lattice */
{
  let fractional = 0;
  let overlap = 0;
  let gaps = 0;
  for (const mode of CLUSTER_MODES) {
    if (mode === 'Void') continue;
    const fills = paint(mode).fills;
    for (const f of fills) {
      if (!Number.isInteger(f.y) || !Number.isInteger(f.h)) fractional++;
    }
    /* Rows are contiguous: sort the distinct row bands and check each one starts where the one
       above ended, give or take the single margin pixel a row is allowed to give up. */
    const bands = [...new Set(fills.map((f) => `${f.y}:${f.h}`))]
      .map((k) => k.split(':').map(Number))
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < bands.length; i++) {
      const prevEnd = bands[i - 1][0] + bands[i - 1][1];
      const d = bands[i][0] - prevEnd;
      if (d < 0) overlap++;
      else if (d > 1) gaps++;   // an untraded level is a legitimate gap; a two-pixel one is not
    }
  }
  if (fractional) {
    fail('integer lattice',
      `${fractional} row rectangles had a fractional top or height. Every one of those is an `
      + 'antialiased edge, and a ladder of them is the soft seam that made the grid look blurred.');
  } else ok('every row is on the integer lattice', 'no antialiased seams');
  if (overlap) fail('lattice overlap', `${overlap} rows overlapped the row above them`);
  else ok('adjacent rows share their boundary', `${gaps} untraded gaps, no overlaps`);
}

/* ------------------------------------------------- 3. no two modes draw the same thing */
{
  const print = new Map();
  for (const mode of CLUSTER_MODES) {
    if (mode === 'Void') continue;
    const ctx = paint(mode);
    /* STROKES count too. Boxed Cluster differs from Delta Cluster by exactly one thing - the rim
       around each cell - and with the rim set to the chart colour it drew nothing a dark theme
       could see, so two menu entries produced one picture and a fill-only fingerprint said they
       were distinct. */
    const sig = [
      ...ctx.fills.map((f) => `F${f.x.toFixed(1)},${f.y},${f.w.toFixed(1)},${f.h},${f.color}`),
      ...ctx.strokes.map((f) => `S${f.x.toFixed(1)},${f.y},${f.w.toFixed(1)},${f.h},${f.color}`),
    ].join('|');
    if (!sig) { fail(`mode ${mode}`, 'drew nothing at all'); continue; }
    const twin = print.get(sig);
    if (twin) {
      fail('distinct modes',
        `"${mode}" draws pixel for pixel what "${twin}" draws. Two entries in the cluster menu `
        + 'that produce one picture is a mode the user cannot reach.');
    }
    print.set(sig, mode);
  }
  if (print.size) ok('every cluster mode draws its own picture', `${print.size} distinct modes`);
}

/* ------------------------------------- 3b. a rim that cannot be seen is not a rim */
{
  const ctx = paint('Boxed Cluster', { boxBorderColor: '#3a4256', boxBorderOpacity: 70 });
  const lum = (c) => {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c);
    const h = String(c).replace('#', '');
    const [r, g, b] = m ? [+m[1], +m[2], +m[3]]
      : [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  if (!ctx.strokes.length) {
    fail('boxed cluster rim', 'the mode drew no border at all - it is a copy of Delta Cluster');
  } else {
    /* Pair each rim with the fill it was drawn over and measure the gap. The rim is the mode. */
    const byRow = new Map();
    for (const f of ctx.fills) byRow.set(`${f.x.toFixed(1)}:${f.y}`, f.color);
    let flat = 0;
    let checked = 0;
    for (const st of ctx.strokes) {
      const fill = byRow.get(`${(st.x - 0.5).toFixed(1)}:${st.y - 0.5}`);
      if (!fill) continue;
      checked++;
      if (Math.abs(lum(st.color) - lum(fill)) < 0.02) flat++;
    }
    if (!checked) fail('boxed cluster rim', 'no rim could be matched to the cell it was drawn on');
    else if (flat > checked * 0.2) {
      fail('boxed cluster rim',
        `${flat} of ${checked} rims are the same luminance as the cell they outline. A border set `
        + 'to the chart colour is invisible on a dark theme, which is how this mode became a '
        + 'pixel-for-pixel copy of Delta Cluster.');
    } else ok('the boxed cell has a rim you can see', `${checked - flat}/${checked} rims contrast`);
  }
}

/* --------------------------------------------- 4. a profile fills the slot it is drawn in */
{
  for (const mode of ['Volume Profile', 'Delta Profile', 'Bid-Ask Profile', 'Delta Ladder Profile']) {
    const fills = paint(mode).fills;
    const longest = fills.reduce((m, f) => Math.max(m, f.w), 0);
    const reach = longest / geom.w;
    /* The busiest level has to reach most of the way across (or, for the two-column modes, most
       of the way across its half). Anything under a third is the stub field. */
    const floor = mode === 'Volume Profile' || mode === 'Delta Profile' ? 0.75 : 0.4;
    if (reach < floor) {
      fail(`profile length: ${mode}`,
        `its longest bar covers ${(reach * 100).toFixed(0)}% of the slot, under the ${floor * 100}% `
        + 'floor. A profile scaled by the shade basis turns every candle into a stub as soon as '
        + 'one loud print lands anywhere in the window.');
    } else ok(`${mode} fills its slot`, `busiest level reaches ${(reach * 100).toFixed(0)}%`);
  }
}

/* ----------------------------------------------- 5. the ramp's low end follows the ground */
{
  const lumOf = (c) => {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c) || [];
    const hex = String(c).replace('#', '');
    const [r, g, b] = m.length
      ? [+m[1], +m[2], +m[3]]
      : [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  const cfg = { ...baseCfg };
  const darkBg = PALETTE.bg;
  const darkLow = lumOf(lowColor(cfg));
  if (darkLow > 0.35) {
    fail('low colour on a dark ground',
      `the quiet end of the ramp is at luminance ${darkLow.toFixed(2)} on a ${darkBg} chart. The `
      + 'reference\'s "toward a white" recipe is written for a WHITE chart; shipped as a constant '
      + 'on a dark one it paints every traded level as a near-white slab.');
  } else ok('low end sits on a dark ground', `luminance ${darkLow.toFixed(2)}`);

  /* And the other way: point the ground at paper and the low end has to come back up, or a light
     theme gets a chart of black cells. */
  applyPalette({ background: { value: '#ffffff' } });
  const lightLow = lumOf(lowColor(cfg));
  if (lightLow < 0.7) {
    fail('low colour on a light ground',
      `the quiet end of the ramp is at luminance ${lightLow.toFixed(2)} on a white chart`);
  } else ok('low end follows a light ground', `luminance ${lightLow.toFixed(2)}`);

  /* An explicit choice still wins: the switch is what makes the derivation optional. */
  const manual = lowColor({ ...cfg, autoLowColor: false, colorLow: '#123456' });
  if (manual !== '#123456') fail('manual low colour', `chose ${manual} over the user's #123456`);
  else ok('a chosen low colour is honoured', 'autoLowColor off');
  applyPalette({ background: { value: darkBg } });

  /* The ramp has to actually MOVE across its span, in both directions, or the tint settings are
     decoration. */
  const lo = rampColor(0, 20, 95, cfg, 1);
  const hi = rampColor(1, 20, 95, cfg, 1);
  if (lumOf(hi) <= lumOf(lo)) fail('ramp direction', 'a busy cell is no brighter than a quiet one');
  else ok('the ramp climbs from the ground', `${lo} -> ${hi}`);
}

/* ------------------------------------------------- 6. the shade basis survives an outlier */
{
  /* One cascade print, fifty times the size of anything else on the screen. Against a maximum
     the whole screen shades to the bottom of the ramp; against a percentile it does not. */
  const spiked = bars.map((b) => ({ ...b, cells: b.cells.map((c) => ({ ...c })) }));
  spiked[3].cells[2].bidVol = 40_000_000;
  const before = shadeBasis(bars, 'Adaptive', 0, 50)(BAR);
  const after = shadeBasis(spiked, 'Adaptive', 0, 50)(BAR);
  if (after > before * 2) {
    fail('outlier resistance',
      `one print moved the shade basis from ${Math.round(before)} to ${Math.round(after)}. A basis `
      + 'taken from the maximum lets a single cascade flatten every other cell on the pane.');
  } else ok('one huge print does not reset the scale', `basis ${Math.round(before)} -> ${Math.round(after)}`);

  /* And the length basis stays the bar's own business regardless. */
  const B = clusterBases(BAR, baseCfg, after);
  if (!(B.len > 0) || B.len > BAR.volume) fail('length basis', `implausible value ${B.len}`);
  else ok('profile length is the bar\'s own scale', `len ${Math.round(B.len)}, side ${Math.round(B.side)}`);
}

/* ------------------------------------------------- 7. dimming keeps the hue, loses the contrast */
{
  const full = rampColor(0.9, 20, 95, baseCfg, 1);
  const quiet = dimmed(full, 0.6);
  if (quiet === full) fail('value-area dim', 'a dimmed cell is identical to an undimmed one');
  else {
    /* Grey is the failure state: a dimmed cell that has lost its channel spread has lost its
       side, which is what the alpha path produced. */
    const ch = (c) => (/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c) || []).slice(1).map(Number);
    const [r, g, b] = ch(quiet);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (spread < 8) fail('value-area dim', `a dimmed cell came out grey (${quiet}) - it lost its side`);
    else ok('a dimmed cell keeps its hue', `${full} -> ${quiet}`);
  }
}

/* ------------------------------------------- 8. every number is readable on its own cell
 *
 * "I cannot read the values" is the other half of the report, and it is a different failure from
 * the ones above: the grid can be perfect and the digits still sit at 1.9:1 on the cell they were
 * printed on. Every mode times every text mode times both grounds, measured through the same
 * groundOf()/inkFor() pair the renderer uses - which is the point of those two being one function
 * each. WCAG's 3:1 is the floor for text this size.
 */
{
  const rel = (c) => {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c);
    const h = String(c).replace('#', '');
    const [r, g, b] = m ? [+m[1], +m[2], +m[3]]
      : [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const ratio = (a, b) => {
    const la = rel(a); const lb = rel(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  const grounds = [['dark', '#131722'], ['light', '#ffffff']];
  const worst = [];
  for (const [themeName, bgHex] of grounds) {
    applyPalette({ background: { value: bgHex } });
    for (const mode of CLUSTER_MODES) {
      if (mode === 'Void') continue;
      const cfg = { ...baseCfg, clusterMode: mode };
      const B = clusterBases(BAR, cfg, basisFor(BAR));
      const inkBasis = mode === 'Bid-Ask Profile' || mode === 'Volume Profile' ? B.len
        : mode === 'Delta Profile' ? B.delta
          : mode === 'Delta Ladder Profile' || mode === 'Delta-Ladder Profile' ? B.side
            : B.shade;
      for (const textMode of TEXT_MODES) {
        if (textMode === 'None') continue;
        const twoSided = textMode === 'Bid-Ask' || textMode === 'Imbalance';
        for (const c of BAR.cells) {
          const vol = c.bidVol + c.askVol;
          if (!vol) continue;
          for (const side of twoSided ? ['bid', 'ask'] : [null]) {
            if (side && !(side === 'bid' ? c.bidVol : c.askVol)) continue;
            const inVa = c.price <= va.high && c.price >= va.low;
            const dim = inVa ? 1 : (cfg.outsideVaOpacity ?? 100) / 100;
            const g = groundOf(mode, c, vol, inkBasis, cfg, side, dim);
            /* An unpainted cell puts its digits on the chart, and the mode's own fallback colour
               carries them - the side pair, or the neutral ink. That pairing is measured too:
               it is where the green-on-green report actually came from. */
            const ground = g || PALETTE.bg;
            const ink = g ? inkFor(g)
              : twoSided ? (side === 'bid' ? PALETTE.sellHi : PALETTE.buyHi)
                : textMode === 'Delta' ? (c.delta >= 0 ? PALETTE.buyHi : PALETTE.sellHi)
                  : PALETTE.ink;
            const r = ratio(ink, ground);
            worst.push({ r, themeName, mode, textMode, side, ink, ground });
          }
        }
      }
    }
  }
  applyPalette({ background: { value: '#131722' } });
  worst.sort((a, b) => a.r - b.r);
  const bad = worst.filter((w) => w.r < 3);
  if (bad.length) {
    const w = bad[0];
    fail('cluster text contrast',
      `${bad.length} of ${worst.length} cell/ink pairings fall under 3:1. Worst: ${w.mode} / `
      + `${w.textMode}${w.side ? ' (' + w.side + ')' : ''} on ${w.themeName} - ${w.ink} on `
      + `${w.ground} at ${w.r.toFixed(2)}:1. Digits that colour on a cell that colour is the `
      + '"I cannot read the values" report, and it is a different failure from a wrong grid.');
  } else {
    const w = worst[0];
    ok('every number clears 3:1 on its own cell',
      `${worst.length} pairings, worst ${w.r.toFixed(2)}:1 (${w.mode}/${w.textMode}, ${w.themeName})`);
  }
}

/* ------------------------------------------------- 9. the text pass survives every combination */
{
  let threw = 0;
  for (const mode of CLUSTER_MODES) {
    for (const textMode of TEXT_MODES) {
      const ctx = recordCtx();
      ctx.font = ''; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.measureText = () => ({ width: 18 });
      ctx.fillText = () => {};
      try {
        const marks = FB.stackedImbalances(BAR, { ratio: 2.5, minStack: 3 });
        drawClusterText(ctx, BAR, { ...geom, va },
          { ...baseCfg, clusterMode: mode, textMode, showImbalanceBoxes: true },
          marks, basisFor(BAR));
      } catch (e) {
        threw++;
        fail(`text pass ${mode}/${textMode}`, e.message);
      }
    }
  }
  if (!threw) ok('the text pass runs for every mode pairing', `${CLUSTER_MODES.length * TEXT_MODES.length} combinations`);
}

for (const n of notes) console.log(n);
if (failures.length) {
  console.log('');
  for (const f of failures) console.log(`  FAIL  ${f}`);
}
console.log(`\n${notes.length + failures.length} cluster checks, ${failures.length} failing`);
process.exitCode = failures.length ? 1 : 0;
