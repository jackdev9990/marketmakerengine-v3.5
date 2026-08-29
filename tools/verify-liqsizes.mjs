/* A PANEL MUST NOT CONTRADICT ITS OWN HEADING.
 *
 * The board prints "Longs 7,172 BTC across 56 positions" and then lists those 56 positions. For a
 * while the list summed to 16,582 BTC, because a row's size was divided out of its notional at the
 * LIQUIDATION price rather than read from the venue: `notional` is the position valued at the
 * MARK, so for a long - whose liquidation price is below the mark - the division inflates, and for
 * a short it shrinks. Every row was wrong, in opposite directions, under a total that was right.
 *
 * Nothing about that is visible in a screenshot; both numbers look like numbers. So it is checked
 * arithmetically against the live board, and the source is checked for the division coming back. */
import { readFileSync } from 'node:fs';

let bad = 0;
const ok = (m) => console.log(`   ok   ${m}`);
const fail = (m) => { console.log(`  FAIL  ${m}`); bad++; };

/* 1. THE SOURCE: no view may divide a notional by a liquidation price to get a size. */
/* One board left: the map view that carried the other one is gone - the map is the chart now, and
   the panel beside it is where a position's size is printed. */
const files = ['web/lib/liqmap-panel.js'];
let divides = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:const|let)\s+(\w*[sS]ize|sz)\s*=\s*([^;]*?notional\s*\/\s*[^;]*?)(?=;)/g)) {
    /* The FALLBACK is allowed: it only runs for a row that arrived without a size. */
    if (/\?\s*r\.sz|r\.sz\s*>\s*0|Number\.isFinite\(r\.sz\)/.test(m[0])) continue;
    fail(`${f} divides a notional to get a size: ${m[2].trim().slice(0, 70)}`);
    divides++;
  }
  if (!/Number\.isFinite\(r\.sz\)/.test(src)) { fail(`${f} never reads the venue's sz`); divides++; }
}
if (!divides) ok(`the board reads the venue's size, with the division only as a fallback  ${files.length} file`);

/* 2. THE ARITHMETIC, against the live board. Skipped rather than failed when it cannot be reached:
      a gate that needs the network must not turn a flat connection into a code failure. */
const base = process.env.LIQ_BASE ?? 'https://liquiditycharts.xyz';
let board = null;
try {
  const res = await fetch(`${base}/api/liqmap?coin=BTC`, { signal: AbortSignal.timeout(20_000) });
  if (res.ok) board = await res.json();
} catch { /* offline */ }

if (!board?.topLong) console.log(`   --   the live board was not reachable, so only the source was checked`);
else {
  for (const [name, rows, total] of [['long', board.topLong, board.longSz], ['short', board.topShort, board.shortSz]]) {
    const sum = (rows ?? []).reduce((a, r) => a + (Number(r.sz) || 0), 0);
    const drift = total > 0 ? Math.abs(sum - total) / total : 1;
    if (!(rows ?? []).length) { fail(`the board listed no ${name} rows`); continue; }
    if (!(total > 0)) { fail(`the board states no ${name} total to check against`); continue; }
    if (drift > 0.01) fail(`${name}s: the rows sum to ${sum.toFixed(0)} under a heading of ${total.toFixed(0)} (${(drift * 100).toFixed(0)}% out)`);
    else ok(`${name}s reconcile: ${rows.length} rows sum to ${sum.toFixed(0)} against a stated ${total.toFixed(0)}`);
    /* And the shape of the bug that was there, stated directly. */
    const old = (rows ?? []).reduce((a, r) => a + (r.liqPx ? r.notional / r.liqPx : 0), 0);
    if (total > 0 && Math.abs(old - total) / total <= 0.01) {
      console.log(`   --   note: on this board the old division happens to agree too, so only the source check is meaningful for ${name}s`);
    }
  }
}

process.exit(bad ? 1 : 0);
