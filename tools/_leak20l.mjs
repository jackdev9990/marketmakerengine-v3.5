/* 20l: three replay leaks - the live tape kept streaming prints from the present during a
 * replay, the shell's day totals counted the future, and chartLastPrice handed the liq dock the
 * REAL last close instead of the cursor's. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/app.js';
let t = readFileSync(P, 'utf8').replace(/\r\n/g, '\n');
const once = (s, tag) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`${tag} x${n}: ${s.slice(0, 80)}`); };

/* 1. the tape: drop live batches while a replay runs - prints arriving NOW are the future. */
const TAPE = `    if (!Array.isArray(batch)) return;

    /* Inverse contracts already quote size in USD;`;
once(TAPE, 'tape');
t = t.replace(TAPE, `    if (!Array.isArray(batch)) return;

    /* REPLAY WITHHOLDS THE PRESENT: while the chart is stepping through history, prints
       arriving from the live stream are the future leaking into the past. Drop them - the tape
       catches up when the run ends, which is what "catches up" means. */
    if (Replay.isOn()) return;

    /* Inverse contracts already quote size in USD;`);

/* 2. the shell's day totals stop at the cursor - the session readout is the session SO FAR. */
const DAY = `  let vol = 0;
  let trades = 0;
  for (const b of S.bars) {`;
once(DAY, 'day');
t = t.replace(DAY, `  let vol = 0;
  let trades = 0;
  /* Replay: the day's totals are the day SO FAR - bars past the cursor have not happened yet. */
  for (const b of Replay.visible(S.bars)) {`);

/* 3. the mark the liq dock and panels quote is the cursor's close, not the tape's. */
const LAST = 'const chartLastPrice = () => S.bars[S.bars.length - 1]?.close;';
once(LAST, 'last');
t = t.replace(LAST, '/* Replay: the "last price" is the cursor\u2019s close - visible() is the identity when off. */\nconst chartLastPrice = () => Replay.visible(S.bars).at(-1)?.close;');

writeFileSync(P, t);
console.log('replay leak fixes applied');
