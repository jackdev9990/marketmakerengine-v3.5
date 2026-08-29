/* The depth journal: what is on disk, and what comes back off it.
 *
 * The heatmap's whole claim is that a line ENDS when the order behind it is filled or pulled. That
 * is not a rendering property - it is a property of the record: the row written after the wall
 * disappeared must not carry the wall. Nothing about that is visible by reading the renderer, and
 * a screenshot cannot tell a line that ended from a line the painter forgot, so it is asserted
 * here against a book that is made to change on purpose.
 *
 *   npx tsx tools/verify-depth.mjs
 */
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  encodeSize, decodeSize, niceStep, encodeRow, decodeRow, parseHeader, headerLine,
  binBook, readDepthGrid, dayOf,
} from '../src/live/depthJournal.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* ---- quantisation: six per cent, and never a negative token ---- */
{
  let worst = 0;
  for (const v of [0.0004, 0.05, 1, 7, 250, 9_999, 1_250_000, 48_000_000]) {
    const back = decodeSize(encodeSize(v));
    worst = Math.max(worst, Math.abs(back - v) / v);
    if (encodeSize(v) < 1) failed++;
  }
  check('sizes round-trip inside 6%', worst < 0.06, `worst ${(worst * 100).toFixed(2)}%`);
  check('empty stays empty', encodeSize(0) === 0 && decodeSize(0) === 0);
  check('every quantised size is a positive base-36 token',
    [0.0004, 1, 48_000_000].every((v) => /^[0-9a-z]+$/.test(encodeSize(v).toString(36))));
}

/* ---- retention can SEE a segment, which is the whole reason it exists ----
 *
 * The sweep used to read the filename stem, so `2026-08-24.2` was not a date to it and every
 * segment after the first survived the retention window for ever. Nothing about that is visible
 * until the disk is full. */
check('a plain day is a day', dayOf('2026-08-24.csv') === '2026-08-24');
check('a segment belongs to its day', dayOf('2026-08-24.2.csv') === '2026-08-24');
check('a tenth segment too', dayOf('2026-08-24.10.csv') === '2026-08-24');
check('and nothing else is ours',
  ['2026-08-24.tmp', 'notes.csv', '2026-08-24.x.csv', '2026-08-24.2.csv.bak', 'README']
    .every((f) => dayOf(f) === ''));

/* ---- a step a person would have picked ---- */
check('nice steps', niceStep(4.6) === 5 && niceStep(1.2) === 2 && niceStep(0.00012) === 0.0002,
  `${niceStep(4.6)} ${niceStep(1.2)} ${niceStep(0.00012)}`);

/* ---- a row read alone means what it meant in sequence ---- */
{
  const bins = new Map([[7700, encodeSize(500)], [7701, encodeSize(12_000)]]);
  const line = encodeRow(1_756_000_000_000, 77_005.5, bins).trim();
  const row = decodeRow(line);
  check('a row decodes standalone',
    row && row.ts === 1_756_000_000_000 && row.mid === 77_005.5 && row.cells.length === 2, line);
  check('a header is not a row', decodeRow('#v1 step=10 base=1.06 off=512 cadence=10000') === null);
  check('a header parses', parseHeader(headerLine(10))?.step === 10);
}

/* ---- the picture: a wall that dies, a gap that is a gap ---- */
const VENUE = 'verifytest';
const SYMBOL = 'TESTSYM';
const dir = join('data', 'depth', VENUE, SYMBOL);
const STEP = 10;
const MID = 77_000;
const WALL = 76_600;             // 0.5% under the mid, inside the recorded window
const CAD = 10_000;

/** A book with even depth and, optionally, one wall. */
const book = (wall) => {
  const b = [];
  const a = [];
  for (let i = 1; i <= 300; i++) {
    b.push([MID - i * 5, 40]);
    a.push([MID + i * 5, 40]);
  }
  if (wall) b.push([WALL, 900_000]);
  return { symbol: SYMBOL, ts: 0, updateId: 1, b, a, full: true };
};

const t0 = Date.UTC(2026, 0, 2, 12, 0, 0);
const day = new Date(t0).toISOString().slice(0, 10);
/* Thirty rows at the recorded cadence. The wall stands for the first ten and is pulled at row 10;
   rows 20-24 are missing entirely, which is a recorder that was not running. */
const lines = [headerLine(STEP)];
for (let i = 0; i < 30; i++) {
  if (i >= 20 && i < 25) continue;
  const binned = binBook(book(i < 10), STEP);
  lines.push(encodeRow(t0 + i * CAD, MID, binned.bins));
}
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${day}.csv`), lines.join(''), 'utf8');

try {
  const rows = 200;
  const cols = 30;
  const priceLo = MID - 1000;
  const priceHi = MID + 1000;
  const g = await readDepthGrid({
    venue: VENUE, symbol: SYMBOL,
    from: t0, to: t0 + 30 * CAD,
    priceLo, priceHi, rows, cols,
  });
  check('the window comes back', !!g && g.cols === cols && g.rows === rows);

  const rowOf = (price) => Math.floor((price - priceLo) / g.rowStep);
  const at = (col, price) => decodeSize(g.grid[col * rows + rowOf(price)]);
  const wallRow = rowOf(WALL);

  check('the wall is on the map while it rests',
    at(0, WALL) > 100_000 && at(9, WALL) > 100_000, `${at(0, WALL)} ${at(9, WALL)}`);
  /* THE ASK, IN ONE LINE: pulled means gone, not faded. */
  check('the line ENDS the moment the wall is pulled',
    at(10, WALL) < 1000 && at(19, WALL) < 1000, `col10 ${at(10, WALL)} col19 ${at(19, WALL)}`);
  check('ordinary depth survives the pull', at(10, MID - 100) > 0);

  check('a column is where its timestamp says',
    g.ts[0] === t0 && g.ts[9] === t0 + 9 * CAD, `${g.ts[0]} vs ${t0}`);

  /* Five missing rows is fifty seconds - past three cadences - so it must read as absent rather
     than as fifty seconds of a book nobody recorded. */
  const holeCols = [20, 21, 22, 23, 24].filter((c) => g.ts[c] === 0);
  check('a recorder gap stays a hole', holeCols.length >= 4, `only ${holeCols.length} of 5 empty`);
  check('recording resumes after the hole', g.ts[25] === t0 + 25 * CAD);

  check('the scale is the biggest thing on the map', g.max > 100_000, String(g.max));
  /* What is NOT written down: the recorded window is two per cent, so a level five per cent out
     never reaches the file - which is where the twenty megabytes a day comes from. */
  const wide = binBook({ symbol: SYMBOL, ts: 0, updateId: 1, full: true,
    b: [[MID - 5, 40], [MID * 0.95, 500_000]], a: [[MID + 5, 40], [MID * 1.05, 500_000]] }, STEP);
  const far = [...wide.bins.keys()].some((i) => Math.abs(i * STEP - MID) > MID * 0.021);
  check('the far book never reaches the file', !far, [...wide.bins.keys()].join(' '));

  /* Zoomed past the cadence, a column between two snapshots carries the last book forward: the
     order did not stop existing between the moments it was written down. */
  const fine = await readDepthGrid({
    venue: VENUE, symbol: SYMBOL,
    from: t0, to: t0 + 5 * CAD, priceLo, priceHi, rows, cols: 50,
  });
  const fineWall = Math.floor((WALL - priceLo) / fine.rowStep);
  const lit = [...Array(50).keys()].filter((c) => fine.grid[c * rows + fineWall] > 0).length;
  check('between snapshots the book carries forward', lit > 40, `${lit}/50 columns lit`);
  /* ---- a day recorded at two different steps still reads as one picture ----
   *
   * The step is stamped per FILE and every row in it is binned at that width, so a rule that
   * improves - or an instrument that moves far enough that its old bins are the wrong size -
   * cannot append. It opens a new segment instead, and the reader has to walk them in order and
   * re-bin each at whatever width it was written at. A segment nobody reads is a day that ends
   * silently at lunchtime. */
  const FINE = 1;
  const t1 = t0 + 30 * CAD;
  const seg2 = [headerLine(FINE)];
  for (let i = 0; i < 20; i++) {
    const binned = binBook(book(true), FINE);
    seg2.push(encodeRow(t1 + i * CAD, MID, binned.bins));
  }
  writeFileSync(join(dir, `${day}.2.csv`), seg2.join(''), 'utf8');

  const both = await readDepthGrid({
    venue: VENUE, symbol: SYMBOL,
    from: t0, to: t1 + 20 * CAD,
    priceLo, priceHi, rows, cols: 50,
  });
  const bothRow = Math.floor((WALL - priceLo) / both.rowStep);
  const early = decodeSize(both.grid[5 * rows + bothRow]);
  const late = decodeSize(both.grid[45 * rows + bothRow]);
  check('the first segment is still read', early > 100_000, String(early));
  /* A HEADERLESS FILE IS AN UNREADABLE FILE, so the one that can produce one is asserted against:
     rows before any header have no step to be binned at and every reader must skip them. */
  const orphan = [encodeRow(t0 + 5 * CAD, MID, binBook(book(true), STEP).bins)].join('');
  writeFileSync(join(dir, `${day}.3.csv`), orphan, 'utf8');
  const withOrphan = await readDepthGrid({
    venue: VENUE, symbol: SYMBOL, from: t0, to: t1 + 20 * CAD, priceLo, priceHi, rows, cols: 50,
  });
  check('rows before a header are skipped rather than mis-binned',
    withOrphan.filled === both.filled, `${withOrphan.filled} vs ${both.filled}`);
  check('the second segment is read too, at its own step', late > 100_000, String(late));
  check('one grid, one step for the reader', both.filled > 40, `${both.filled} columns`);
} finally {
  if (existsSync(join('data', 'depth', VENUE))) rmSync(join('data', 'depth', VENUE), { recursive: true, force: true });
}

console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
