/* 21z.58 patch: CPR and CPL render one layer ABOVE the candles (owner: "when I run the CPR into
   the candles by scrolling left, the candles ... mixes, it's on the same layer ... move the CPR
   a level above the candles"). The two blocks are lifted out of the under-candle section and
   re-inserted just before the candle-statistics pass. CRLF-safe anchored cut/paste. */
import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('../web/app.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
let s = readFileSync(p, 'utf8');

/* 1 - cut the two blocks (CPL heading .. CPR block end) */
const cutRe = /  \/\* ---- CPL: a finished period, parked on the left to trade against ---- \*\/\r?\n[\s\S]*?   \} finally \{ ctx\.restore\(\); \}\r?\n    \} catch \(e\) \{ overlayError\('CPR', e\); \}\r?\n  \}\r?\n/;
const cut = s.match(cutRe);
if (!cut || cut.length !== 1) { console.error('cut anchor miss (' + (cut ? cut.length : 0) + ')'); process.exit(1); }
const blocks = cut[0].replace(/\r?\n/g, '\r\n');
console.log('ok  cut the CPL+CPR blocks (' + blocks.length + ' bytes)');

/* 2 - remove from the under-candle position */
s = s.replace(cutRe, '');

/* 3 - insert before the candle-statistics pass, with the new layering note */
const head = '  /* ---- candle statistics: volume and delta printed above each candle ----';
const insRe = /  \/\* ---- candle statistics: volume and delta printed above each candle ----/;
if (s.match(new RegExp(insRe.source, 'g'))?.length !== 1) { console.error('insert anchor miss'); process.exit(1); }
const stamped = blocks
  .replace('/* ---- CPL: a finished period, parked on the left to trade against ---- */',
    `/* ---- CPL: a finished period, parked on the left to trade against ----
      ONE LAYER ABOVE THE CANDLES - owner, 2026-10-01: "run the CPR into the candles by
      scrolling left [and] the candles ... mixes, it's on the same layer ... move the CPR a
      level above the candles." Both columns moved down the frame to after the candle pass:
      a candle scrolling under a column now passes UNDER it, the way a level scrolls under a
      drawing, instead of painting through it. */`)
  .replace('/* ---- CPR: the period profile, or the live book, in its own column ---- */',
    '/* ---- CPR: the period profile, or the live book, in its own column - above the candles, with the CPL ---- */')
  .replace(/\r?\n/g, '\r\n');
s = s.replace(insRe, () => stamped + head);

writeFileSync(p, s);
console.log('patch58 complete');
