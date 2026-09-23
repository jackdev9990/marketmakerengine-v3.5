/* Dry-run the econ calendar source WITHOUT the network: fetch is mocked with a fixture, so the
   emit path (preview window, country/impact filter, freshness gate, once-only) is exercised
   deterministically. Run: npx tsx tools/_calprobe.mts */
import { fetchEconCalendar, calendarTracked } from '../src/news/calendar.js';

const now = Date.now();
const min = 60_000;
const ev = (title: string, country: string, mins: number, impact: string, forecast = '', previous = '', actual = '') =>
  ({ title, country, date: new Date(now + mins * min).toISOString(), impact, forecast, previous, actual });

/* One released 30 minutes ago with the consensus it beat (release row, freshness gate open),
   one 30 minutes ahead inside the preview window (USD High), one ahead but Medium (filtered),
   one High but ten hours out (outside the window), one in the window but a non-carried country
   for its impact (double filter), and one released 3 hours ago (freshness gate closed). */
const fixture = [
  ev('CPI y/y', 'USD', -30, 'High', '3.1%', '2.9%'),
  ev('Employment Change', 'AUD', -30, 'High', '21.5K', '-15.8K'),
  ev('Rate Decision', 'EUR', 30, 'High', '2.15%', '2.15%'),
  ev('PMI', 'USD', 30, 'Medium', '51.0', '50.5'),
  ev('GDP q/q', 'JPY', 600, 'High', '0.3%', '0.2%'),
  ev('Retail Sales', 'GBP', 30, 'High', '0.4%', '0.1%'),
  ev('Trade Balance', 'CAD', 30, 'Medium', '1.0B', '1.2B'),
  ev('Housing Starts', 'USD', -180, 'High', '1.35M', '1.31M'),
];

(globalThis as { fetch: unknown }).fetch = (async () =>
  new Response(JSON.stringify(fixture), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;

const rows = await fetchEconCalendar();
console.log(`emitted ${rows.length} row(s); said-map now ${calendarTracked()}`);
for (const r of rows) console.log(' -', r.title);

/* CPI release + AUD release (both 30min old, inside the freshness gate), EUR + GBP previews.
   The -30min events cannot ALSO preview (they are in the past); PMI/CAD fall to impact, JPY to
   the window, Housing Starts to freshness. */
const want = 4;
if (rows.length !== want) {
  console.error(`FAIL: expected ${want} rows, got ${rows.length}`);
  process.exit(1);
}
/* ONCE-ONLY: a second poll of the same week must answer with nothing new. */
const again = await fetchEconCalendar();
if (again.length !== 0) {
  console.error(`FAIL: the second poll re-emitted ${again.length} row(s)`);
  process.exit(1);
}
console.log('PASS');
