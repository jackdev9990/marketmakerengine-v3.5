/* What does a finer price step actually COST?
 *
 *   npx tsx tools/_depthstep.mjs
 *
 * The journal writes SPARSE rows - only bins that hold something - so halving the step does not
 * double the file. It cannot: the venue publishes a fixed number of levels, and past the point
 * where a bin holds about one level, finer bins are empty bins and empty bins are free. This asks
 * a live Bybit ladder where that point is, because the answer decides how chunky the map looks
 * when somebody zooms into a two hundred dollar range.
 */
import { subscribeBybitBook } from '../src/live/bybitBook.js';
import { binBook, encodeRow, niceStep } from '../src/live/depthJournal.js';

const SYMBOL = process.argv[2] ?? 'BTCUSD';
let book = null;
const off = subscribeBybitBook(SYMBOL, (b) => { if (b.full !== false) book = b; }, 500);

await new Promise((r) => setTimeout(r, 12_000));
off();

if (!book) {
  console.log('no full ladder arrived');
  process.exit(1);
}

const mid = (book.b[0][0] + book.a[0][0]) / 2;
const reach = (book.hi ?? 0) > (book.lo ?? 0) ? book.hi - book.lo : mid * 0.02;
console.log(`${SYMBOL}  mid ${mid.toFixed(1)}  levels ${book.b.length + book.a.length}  reach $${reach.toFixed(0)}`);
console.log(`current rule: reach/350 -> $${niceStep(reach / 350)}\n`);
console.log('  step   bins/row   bytes/row   MB/day @10s   $/bin at 900px over a $260 range');
for (const step of [0.5, 1, 2, 2.5, 5, 10, 20]) {
  const binned = binBook(book, step);
  if (!binned) continue;
  const bytes = Buffer.byteLength(encodeRow(Date.now(), mid, binned.bins));
  const perDay = (bytes * 8640) / 1e6;
  const px = (step / 260) * 900;
  console.log(
    `  $${String(step).padEnd(5)} ${String(binned.bins.size).padStart(6)}   ${String(bytes).padStart(8)}   ${perDay.toFixed(1).padStart(9)}   ${px.toFixed(1)}px`,
  );
}
process.exit(0);
