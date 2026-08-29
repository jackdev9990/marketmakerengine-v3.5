/* Read-only: is the boot fold actually reading a tail, and what does each phase cost?
   Prints offsets first and parses nothing until asked, so it cannot OOM the box by accident. */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { journalOffsetFor, tailWindow, parseTapeCsv, readDayFile, datasetKeysFor } from '../src/ingest/importTape.js';
import { FootprintAccumulator } from '../src/aggregate/accumulator.js';

const day = new Date().toISOString().slice(0, 10);
const doParse = process.argv.includes('--parse');
const mb = (n: number) => (n / 1048576).toFixed(1).padStart(6);

for (const venue of readdirSync('data/bars')) {
  for (const symbol of readdirSync(join('data', 'bars', venue))) {
    const file = join('data', 'journal', venue, symbol, `${day}.csv`);
    if (!existsSync(file)) continue;
    const size = statSync(file).size;
    let t = Date.now();
    const from = tailWindow(venue, symbol, day);
    const tWin = Date.now() - t;
    t = Date.now();
    const off = from === undefined ? 0 : journalOffsetFor(file, from);
    const tOff = Date.now() - t;
    const read = size - off;
    let extra = '';
    if (doParse) {
      t = Date.now();
      const byDay = parseTapeCsv(file, venue, symbol, off);
      const tParse = Date.now() - t;
      const n = [...byDay.values()].reduce((s, a) => s + a.length, 0);
      t = Date.now();
      for (const key of datasetKeysFor(venue, symbol)) readDayFile(key, day);
      const tHeld = Date.now() - t;
      /* The unmeasured half of the fold, minus the write: accumulate, finish, merge, serialise. */
      let tAcc = 0; let tFin = 0; let tSer = 0;
      for (const key of datasetKeysFor(venue, symbol)) {
        const trades = byDay.get(day) || [];
        const acc = new FootprintAccumulator(key.tickSize, key.tfMs);
        t = Date.now();
        for (const tr of trades) acc.add(tr);
        tAcc += Date.now() - t;
        t = Date.now();
        const { bars } = acc.finish(0);
        tFin += Date.now() - t;
        const held = readDayFile(key, day);
        t = Date.now();
        for (const b of bars) held.set(b.timeStart, b);
        const ordered = [...held.values()].sort((a, b) => a.timeStart - b.timeStart);
        let n = 0; for (const b of ordered) n += JSON.stringify(b).length;
        tSer += Date.now() - t;
        if (n < 0) console.log('unreachable');
      }
      extra = `  parse ${String(tParse).padStart(5)}ms (${n} trades)  readDay ${String(tHeld).padStart(3)}ms`
        + `  acc ${String(tAcc).padStart(6)}ms  finish ${String(tFin).padStart(5)}ms  merge+ser ${String(tSer).padStart(5)}ms`
        + `  heap ${Math.round(process.memoryUsage().heapUsed / 1048576)}MB`;
    }
    console.log(`${venue}/${symbol}\tfile ${mb(size)}MB  window ${from === undefined ? 'NONE (FULL FOLD)' : 'tail'}`
      + `  reads ${mb(read)}MB  tailWindow ${String(tWin).padStart(5)}ms  offset ${String(tOff).padStart(4)}ms${extra}`);
  }
}
