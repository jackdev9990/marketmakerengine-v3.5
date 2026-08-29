/* A SCOPE THAT SAYS "SESSION" HAS TO MEAN THE SESSION.
 *
 * Four panes offer the same three-way choice - Full data, Visible range, Session - over what a
 * running total accumulates from. Two of them were wrong in two different ways:
 *
 *   - the open-interest pane, the net long/short panes and the footprint statistics strip took
 *     Session to mean the UTC day, while the CVD pane beside them took it to mean `data.session`.
 *     One setting, two different days, on one screen.
 *   - the big-trades pane printed its scope in the pane header and applied it to nothing. The
 *     total always began at the left edge, whichever of the three was chosen. verify:controls
 *     cannot see that: the setting IS read, just only to be printed.
 *
 * So this does not ask whether a setting is read. It renders the pane twice, changing only the
 * scope, and asks whether the PIXELS moved - over a fixture that deliberately spans two sessions,
 * because over one session every scope is the same scope and the check would pass on anything.
 *
 * Run: npm run verify:panescope
 */
import { drawOi, drawNetSide, drawBigPane, drawDBars, drawFpbs } from '../web/lib/panes.js';
import { fpbsRowDefaults } from '../web/lib/settings.js';

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

/* ------------------------------------------------------------------ fixture */

/* THREE UTC DAYS of 15-minute bars, so a UTC session boundary and a NASDAQ one (13.5h) fall in
   different places and a pane that confuses them draws something different. */
const bars = [];
const oi = [];
let t = Date.UTC(2026, 7, 17, 0, 0);
let px = 64000;
for (let i = 0; i < 288; i++) {
  px += Math.sin(i / 11) * 30 + (i % 17 === 0 ? 60 : -3);
  const cells = [];
  for (let k = -4; k <= 4; k++) {
    cells.push({ price: Math.round((px + k * 10) / 10) * 10, bidVol: 120 + k * 3, askVol: 110 - k * 2, trades: 3 });
  }
  cells.sort((a, b) => b.price - a.price);
  bars.push({
    timeStart: t, open: px, close: px + 5, high: cells[0].price + 10, low: cells[cells.length - 1].price,
    volume: cells.reduce((s, c) => s + c.bidVol + c.askVol, 0),
    delta: Math.round(Math.sin(i / 5) * 400), cvdClose: i * 3, cells,
  });
  oi.push({ open: 500_000 + i * 40, high: 500_100 + i * 40, low: 499_900 + i * 40, close: 500_050 + i * 40 });
  t += 15 * 60_000;
}

/** A context that records the SHAPE of what was drawn, not merely that something was. */
function recorder() {
  const marks = [];
  const state = {
    font: '10px m', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1,
    fillStyle: '#000', strokeStyle: '#000',
  };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === 'canvas') return { width: 1200, height: 400 };
      if (k in state) return state[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 6 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return (...a) => {
        for (const x of a) {
          if (typeof x === 'number' && !Number.isFinite(x)) {
            throw new Error(`non-finite argument to ${String(k)}: ${a.join(',')}`);
          }
        }
        /* The drawing calls, their numbers rounded, AND the colour in force.
         *
         * Colour was left out of the first version of this, and the footprint statistics strip
         * then read as unaffected by its own scope - because a heat strip's cells never MOVE,
         * they only change colour. For a pane whose whole output is a grade, ignoring colour is
         * ignoring the output. */
        if (['fillRect', 'strokeRect', 'fillText', 'moveTo', 'lineTo'].includes(k)) {
          const nums = a.map((x) => (typeof x === 'number' ? Math.round(x) : String(x))).join(',');
          marks.push(`${String(k)}:${nums}:${state.fillStyle}/${state.strokeStyle}`);
        }
      };
    },
    set(_, k, v) { state[k] = v; return true; },
  });
  return { ctx, marks };
}

const pane = { id: 'x', y: 0, h: 160, list: [] };
const geom = {
  plotW: 1200,
  /* Wide enough that the strip prints its numbers: below its minimum text width it draws colour
     only, and a gate that never sees the text is testing half the pane. */
  barX: (i) => i * 12 + 6,
  barW: 12,
  labelFont: 10,
  clipTop: 0,
  clipBottom: 400,
};

/** Draw once and return a signature of what landed on the canvas. */
function shape(draw) {
  const r = recorder();
  try {
    draw(r.ctx);
  } catch (e) {
    return { error: e.message };
  }
  return { sig: r.marks.join('|'), n: r.marks.length };
}

/* ------------------------------------------------------------------ the panes */

/* The preset name, not an offset: a session that keeps DST opens at two different UTC hours
   across the year, so an offset is not a property a pane can be handed. */
const NASDAQ = 'NASDAQ USA';
const UTC = 'Default UTC';

const CASES = [
  {
    name: 'OI, Line type',
    key: 'lineType',
    draw: (cfg) => (ctx) => drawOi(ctx, pane, bars, geom, {
      source: 'bybit', candles: true, textType: 'None', histogram: false,
      shortNumbers: true, showLastValue: true, fillSession: true, fillOpacity: 13,
      zigZag: false, zigZagMinPct: 0.5, ...cfg,
    }, oi, oi),
  },
  {
    name: 'Net longs, NL type',
    key: 'scope',
    draw: (cfg) => (ctx) => drawNetSide(ctx, pane, bars, geom, {
      fillOpacity: 13, histogram: false, textType: 'None', fullHeight: false,
      shortNumbers: true, showLastValue: true, zeroLine: true,
      openColor: '#21a179', exitColor: '#cf4a45', ...cfg,
    }, oi, 'long'),
  },
  {
    name: 'Big trades, Data scope',
    key: 'scope',
    draw: (cfg) => (ctx) => drawBigPane(ctx, pane, bars, geom, {
      mode: 'Cumulative', source: 'Both', splitSides: true, minUsd: 50_000, lineWidth: 2,
      buyColor: '#21a179', sellColor: '#cf4a45', ...cfg,
    }, bars.map((b, i) => ({
      t: b.timeStart + 60_000, p: b.close, usd: 80_000 + (i % 13) * 40_000,
      side: i % 3 ? 'buy' : 'sell', n: 1,
    }))),
  },
  {
    name: 'CVD pane, CVD type',
    key: 'cvdType',
    /* `showCvdLine` is what draws the line the scope moves; without it the pane paints its frame
       and nothing else, which is four marks and no signal. */
    draw: (cfg) => (ctx) => drawDBars(ctx, pane, bars, geom, {
      mode: 'CVD', showCvdLine: true, showHistogram: false, shortNumbers: true,
      showLastValue: true, fillOpacity: 13, ...cfg,
    }, bars.map((b, i) => i * 3)),
  },
];

console.log('\nSession is a different scope from Visible range');
for (const c of CASES) {
  const vis = shape(c.draw({ [c.key]: 'Visible range', session: UTC }));
  const ses = shape(c.draw({ [c.key]: 'Session', session: UTC }));
  if (vis.error || ses.error) { fail(`${c.name}: threw - ${vis.error || ses.error}`); continue; }
  if (!vis.n) { fail(`${c.name}: drew nothing at all`); continue; }
  (vis.sig !== ses.sig ? ok : fail)(`${c.name}: choosing Session changes the drawing (${vis.n} marks)`);
}

console.log('\nand a Session honours data.session');
for (const c of CASES) {
  const utc = shape(c.draw({ [c.key]: 'Session', session: UTC }));
  const nas = shape(c.draw({ [c.key]: 'Session', session: NASDAQ }));
  if (utc.error || nas.error) { fail(`${c.name}: threw - ${utc.error || nas.error}`); continue; }
  (utc.sig !== nas.sig ? ok : fail)(`${c.name}: a NASDAQ session is not a UTC one`);
}

/* The statistics strip carries the same choice per ROW rather than per pane. */
console.log('\nand so does the footprint statistics strip');
{
  /* The real row shape, from the settings module that defines it - a hand-written literal here
     would drift the moment a field is added and this gate would quietly stop testing anything. */
  const rows = (cvdType) => [fpbsRowDefaults('CVD', { cvdType })];
  const draw = (rowSpec, session) => (ctx) => drawFpbs(ctx, { ...pane, h: 40 }, bars, geom, {
    rowSpec, hideZeros: false, legendLeft: true, zone: 'UTC',
    colorGradeSteps: 8, colorGradeStopPct: 90, session,
  });
  const vis = shape(draw(rows('Visible range'), UTC));
  const ses = shape(draw(rows('Session'), UTC));
  const nas = shape(draw(rows('Session'), NASDAQ));
  if (vis.error || ses.error || nas.error) fail(`strip threw - ${vis.error || ses.error || nas.error}`);
  else {
    (vis.sig !== ses.sig ? ok : fail)(`CVD row: choosing Session changes the drawing (${vis.n} marks)`);
    (ses.sig !== nas.sig ? ok : fail)('CVD row: a NASDAQ session is not a UTC one');
  }
}

console.log(failures ? `\n${failures} FAILING` : '\nevery Session scope means the session');
process.exitCode = failures ? 1 : 0;
