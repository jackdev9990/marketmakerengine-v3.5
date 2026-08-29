/* Compute today's marker levels from our own stored grid, and print them beside the venue's own
 * daily candle. Working tool, not shipped. */
import { periodLevels } from '../web/lib/levels.js';

const SYMBOL = process.argv[2] || 'BTCUSD';
const VENUE = process.argv[3] || 'bybit';
const TF = process.argv[4] || '15';
const TICK = process.argv[5] || '10';

const today = new Date().toISOString().slice(0, 10);
const from = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

const q = new URLSearchParams({ symbol: SYMBOL, venue: VENUE, tf: TF, tick: TICK, from, to: today });
const r = await fetch(`http://localhost:8090/api/bars?${q}`).then((x) => x.json());
if (r.error) { console.log('API error:', r.error); process.exit(1); }
const bars = r.bars || [];
console.log(`bars: ${bars.length}  first ${new Date(bars[0]?.timeStart).toISOString()}  last ${new Date(bars[bars.length - 1]?.timeStart).toISOString()}`);

const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: Number(TICK), session: 'Default UTC', rawPoc: {} });
const byPrefix = {};
for (const l of levels) (byPrefix[l.prefix] ||= {})[l.level] = l.price;
for (const p of ['d', 'pd', 'w', 'pw', 'm', 'pm']) {
  if (!byPrefix[p]) continue;
  const v = byPrefix[p];
  console.log(`${p.padEnd(3)} O ${f(v.open)} H ${f(v.high)} L ${f(v.low)} C ${f(v.close)}  VWAP ${f(v.vwap)} EQ ${f(v.eq)} POC ${f(v.poc)} VAH ${f(v.vah)} VAL ${f(v.val)}`);
}

/* Straight from our own bars, no profile maths in the way - if these disagree with the venue the
   problem is the DATA, and if they agree but the levels do not the problem is the grouping. */
const startOfDay = Date.UTC(...new Date().toISOString().slice(0, 10).split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
const todayBars = bars.filter((b) => b.timeStart >= startOfDay);
console.log(`\nour bars since ${new Date(startOfDay).toISOString()}: ${todayBars.length}`);
if (todayBars.length) {
  console.log(`  raw O ${f(todayBars[0].open)} H ${f(Math.max(...todayBars.map((b) => b.high)))} `
    + `L ${f(Math.min(...todayBars.map((b) => b.low)))} C ${f(todayBars[todayBars.length - 1].close)}`);
}

function f(n) { return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '-'; }
