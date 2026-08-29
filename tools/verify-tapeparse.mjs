/* The streamed journal parse is the same parse.
 *
 * parseTapeCsv used to readFileSync a whole day journal and split it. Measured on the box against
 * one 56MB file (binance-um ETHUSDT, 1,445,777 lines): 654ms and 56MB for the read, 538ms and 55MB
 * for the split, 401MB of heap peak in total over eight seconds of blocked event loop - and fifteen
 * datasets are folded in a row, at boot and every fifteen minutes, against a 520MB heap ceiling.
 * It reached the ceiling and the service died three times with the site answering 502.
 *
 * Reading through a fixed buffer is only a safe trade if not one trade changes, which is what this
 * checks: the same days, the same order, the same field-for-field trades, including the awkward
 * cases a hand-rolled line splitter gets wrong - no trailing newline, CRLF, a blank line, a line
 * longer than the buffer, and a multi-byte character straddling a chunk boundary.
 *
 * AND THE SAME PARSE AGAIN WHEN IT PAUSES IN THE MIDDLE. The scheduled fold now uses
 * parseTapeCsvChunked, which is the same loop handing the event loop back every twenty thousand
 * lines - because fifteen datasets folding back to back held the loop for 400ms to 1.7s each, at
 * boot and then every fifteen minutes. Two loops over one line parser is one line parser too many
 * to leave unchecked, so every case below is parsed both ways and compared. The 40,000-line case
 * crosses the yield boundary twice, which is the point of its size.
 *
 *   node tools/verify-tapeparse.mjs
 *   node tools/verify-tapeparse.mjs data/journal/bybit/BTCUSD/2026-08-24.csv   # and a real one
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTapeCsv, parseTapeCsvChunked } from '../src/ingest/importTape.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const dir = mkdtempSync(join(tmpdir(), 'tapeparse-'));
const write = (name, text) => {
  const p = join(dir, name);
  writeFileSync(p, text);
  return p;
};

/* The reference: exactly what the function did before, kept here so the comparison is against the
   old behaviour rather than against my idea of it. */
function oldParse(text, venue, symbol) {
  const byDay = new Map();
  const seenIds = new Set();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [tsS, side, qtyS, priceS, idS] = line.split(',');
    const ts = Number(tsS);
    const size = parseFloat(qtyS ?? '');
    const price = parseFloat(priceS ?? '');
    if (!Number.isFinite(ts) || !(size > 0) || !(price > 0)) continue;
    const id = idS ? idS.trim() : '';
    if (id) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
    }
    const t = { ts, price, size, side: (side ?? '').startsWith('b') ? 'buy' : 'sell', venue, symbol, ...(id ? { id } : {}) };
    const day = new Date(ts).toISOString().slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(t);
    else byDay.set(day, [t]);
  }
  return byDay;
}

const shape = (m) => JSON.stringify([...m.entries()].map(([d, list]) => [d, list]));

const DAY = Date.UTC(2026, 7, 24);
const row = (i, id) => `${DAY + i * 1000},${i % 2 ? 'buy' : 'sell'},${(i % 9) + 0.5},${60000 + (i % 50)}${id === false ? '' : `,${id ?? `e${i}`}`}`;

const cases = {
  'a plain file': `${row(0)}\n${row(1)}\n${row(2)}\n`,
  'no trailing newline': `${row(0)}\n${row(1)}`,
  'a blank line in the middle': `${row(0)}\n\n${row(1)}\n`,
  'CRLF line endings': `${row(0)}\r\n${row(1)}\r\n`,
  'a repeated exec id': `${row(0, 'same')}\n${row(1, 'same')}\n${row(2, 'other')}\n`,
  'lines with no id column': `${row(0, false)}\n${row(1, false)}\n`,
  'a zero-price placeholder print': `${DAY},buy,0,0,e0\n${row(1)}\n`,
  'a midnight straddle': `${DAY - 1000},buy,1,60000,a\n${row(0, 'b')}\n`,
  'an empty file': '',
  'one line only': `${row(0)}\n`,
  /* Bigger than the 1MB read buffer, so the carry between chunks is exercised for real. */
  'more than one buffer of lines': `${Array.from({ length: 40_000 }, (_, i) => row(i)).join('\n')}\n`,
  /* A multi-byte character positioned to straddle a chunk boundary: the id column is where a
     stray byte would land, and a mangled id is a silently missed dedupe. */
  'a multi-byte character across a chunk join': `${'x'.repeat(1 << 20).replace(/^.{20}/, `${DAY},buy,1,60000,`)}€\n${row(1)}\n`,
};

for (const [name, text] of Object.entries(cases)) {
  const path = write(`${name.replace(/[^a-z]+/gi, '-')}.csv`, text);
  const now = parseTapeCsv(path, 'bybit', 'BTCUSD');
  const then = oldParse(text, 'bybit', 'BTCUSD');
  const same = shape(now) === shape(then);
  let detail = '';
  if (!same) {
    const a = [...now.values()].flat().length;
    const b = [...then.values()].flat().length;
    detail = `streamed ${a} trades over ${now.size} day(s), whole-file ${b} over ${then.size}`;
  }
  check(name, same, detail);

  /* Same file, parsed in slices. A yield cannot be allowed to drop, duplicate or reorder a line,
     and the awkward cases above are exactly where it would. */
  const chunked = await parseTapeCsvChunked(path, 'bybit', 'BTCUSD');
  check(`${name}, parsed in slices`, shape(chunked) === shape(now),
    shape(chunked) === shape(now) ? '' : `sliced ${[...chunked.values()].flat().length} trades, whole ${[...now.values()].flat().length}`);
}

rmSync(dir, { recursive: true, force: true });

/* ------------------------------------------------------- and against a real journal, if given */

const given = process.argv[2];
if (given) {
  const { readFileSync, statSync, copyFileSync } = await import('node:fs');
  const mb = (n) => Math.round(n / 1048576);
  /* SNAPSHOT IT FIRST. Today's journal is being appended to by a live socket while this runs, so
     parsing it three times parses three different files and the slowest run sees the most trades.
     That is not a finding, it is a race with the recorder: it read 1,125 extra prints and failed a
     check that was right about the parse and wrong about the file. Copy, then compare. */
  const snapDir = mkdtempSync(join(tmpdir(), 'tapeparse-real-'));
  const real = join(snapDir, 'snapshot.csv');
  copyFileSync(given, real);
  console.log(`\n${given}  ${mb(statSync(real).size)}MB (snapshot)`);

  const t0 = Date.now();
  const now = parseTapeCsv(real, 'v', 's');
  const streamMs = Date.now() - t0;

  const t1 = Date.now();
  const then = oldParse(readFileSync(real, 'utf8'), 'v', 's');
  const wholeMs = Date.now() - t1;

  check('a real journal parses to exactly the same trades', shape(now) === shape(then),
    `streamed ${[...now.values()].flat().length}, whole-file ${[...then.values()].flat().length}`);
  console.log(`        streamed ${streamMs}ms, whole-file ${wholeMs}ms`);

  /* The slices, on the file that actually matters, with the worst pause measured rather than
     assumed - the whole point of the change is that no single hold is long.
     MEASURED SYNCHRONOUSLY, at the moment the parse asks to breathe. Timing it inside the
     setImmediate callback instead measures the gap BETWEEN slices, which includes every other
     callback the yield just let run - so it reported the hold getting worse as the slices got
     smaller, which is the opposite of what was happening. */
  let worst = 0;
  let last = Date.now();
  const t2 = Date.now();
  const sliced = await parseTapeCsvChunked(real, 'v', 's', 0, () => {
    worst = Math.max(worst, Date.now() - last);
    return new Promise((r) => setImmediate(() => { last = Date.now(); r(); }));
  });
  const slicedMs = Date.now() - t2;
  check('a real journal parses to the same trades in slices', shape(sliced) === shape(now),
    `sliced ${[...sliced.values()].flat().length}, whole ${[...now.values()].flat().length}`);
  console.log(`        sliced ${slicedMs}ms, worst single hold ${worst}ms`);
  rmSync(snapDir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} check(s) failed` : '\nthe streamed parse is the same parse, sliced or not');
process.exitCode = failed ? 1 : 0;
