/* EVERY VENUE, END TO END, THROUGH THE DOORS A BROWSER USES.
 *
 * The product went from one venue to five in a night, and a venue is not one thing: it is an
 * archive adapter, a place in the warehouse, a websocket tape, a journal, a row in the picker, an
 * exchange tick, and a market label. Any one of those can be missing while the other six look
 * fine - a chart that draws yesterday and never updates, a tick control that means something
 * different on this instrument than on the last one, a picker row that fetches into a folder
 * nothing reads back.
 *
 * So this asks each venue the same five questions over HTTP, the way the browser does, rather
 * than reaching into modules that would answer from the same assumptions that built them:
 *
 *   IT IS LISTED.        /api/symbols knows it, with a market label that is not empty. A dataset
 *                        the picker cannot name is a dataset nobody can open.
 *   IT SERVES BARS.      /api/bars returns candles for its most recent day, and every one of them
 *                        balances - volume equals its two sides, unless it is a candle fill.
 *   IT KNOWS ITS TICK.   /api/bars carries exchangeTick, because "Tick x20" means twenty of the
 *                        INSTRUMENT's steps and a venue that answers null makes the control mean
 *                        one thing here and another thing on the next chart.
 *   IT IS LIVE.          /api/live accepts the venue and the socket is connected in
 *                        /api/live/status. A venue with an archive and no tape is a day stale.
 *   ITS UNIT IS SANE.    A linear or spot instrument counts the base asset, an inverse one counts
 *                        contracts. A day of BTC that reports two million "BTC" traded is an
 *                        inverse feed wearing a spot label, and no other check would catch it.
 *
 *   npm run serve
 *   npm run verify:venues
 */
const HOST = process.env.HOST || 'http://localhost:8080';

/** What each venue is, so the unit check has something to compare against. */
const EXPECT = {
  bybit: { live: true, unit: (s) => (s.endsWith('USDT') ? 'base' : 'contracts') },
  'bybit-spot': { live: true, unit: () => 'base' },
  'binance-um': { live: true, unit: () => 'base' },
  'binance-spot': { live: true, unit: () => 'base' },
  'binance-cm': { live: false, unit: () => 'contracts' },
  coinbase: { live: true, unit: () => 'base' },
  hyperliquid: { live: false, unit: () => 'base' },
};

/* A day of one BTC-ish instrument is thousands of coins, or hundreds of millions of dollars.
   Three orders of magnitude between them is plenty to tell which one a number is. */
const BASE_MAX = 5_000_000;

const get = async (path) => {
  const r = await fetch(HOST + path);
  if (!r.ok) throw new Error(`HTTP ${r.status} ${path}`);
  return r.json();
};

let failed = 0;
const rows = [];
const say = (venue, symbol, check, ok, detail = '') => {
  rows.push({ venue, symbol, check, ok, detail });
  if (!ok) failed++;
};

const symbols = (await get('/api/symbols')).symbols ?? [];
if (!symbols.length) {
  console.log('No datasets on disk - nothing to verify. Run a backfill first.');
  process.exit(0);
}
const status = await get('/api/live/status');
const connected = new Set(
  (status.tapeSockets ?? []).filter((s) => s.connected).flatMap((s) => s.symbols ?? []),
);

/* One instrument per venue - the one with the most history, which is the one a person opens. */
const pick = new Map();
for (const s of symbols) {
  const cur = pick.get(s.venue);
  if (!cur || s.days > cur.days) pick.set(s.venue, s);
}

for (const [venue, set] of pick) {
  const symbol = set.symbol;
  const expect = EXPECT[venue];

  say(venue, symbol, 'listed with a market', !!set.market, set.market || '(empty)');

  let bars;
  try {
    bars = await get(`/api/bars?symbol=${encodeURIComponent(symbol)}&venue=${venue}`
      + `&tf=15&tick=20&from=${set.last}&to=${set.last}`);
  } catch (e) {
    say(venue, symbol, 'serves bars', false, e.message);
    continue;
  }
  const list = bars.bars ?? [];
  say(venue, symbol, 'serves bars', list.length > 0, `${list.length} bars on ${set.last}`);

  /* Every bar balances. A candle fill carries the venue's volume and no ladder, by design. */
  const unbalanced = list.filter((b) => b.src !== 'candle'
    && Math.abs(b.volume - (b.totalBid + b.totalAsk)) > 1e-6 * Math.max(1, b.volume));
  say(venue, symbol, 'every bar balances', unbalanced.length === 0, `${unbalanced.length} off`);

  say(venue, symbol, 'knows its exchange tick', Number(bars.exchangeTick) > 0,
    String(bars.exchangeTick));

  /* The unit. A day's volume in the base asset is thousands; in contracts it is millions. */
  const dayVol = list.reduce((a, b) => a + (b.volume || 0), 0);
  const wantBase = expect ? expect.unit(symbol) === 'base' : true;
  const looksBase = dayVol < BASE_MAX;
  say(venue, symbol, `counts ${wantBase ? 'the base asset' : 'contracts'}`, looksBase === wantBase,
    `day volume ${Math.round(dayVol).toLocaleString()}`);

  if (expect?.live) {
    const live = await fetch(`${HOST}/api/live?symbol=${encodeURIComponent(symbol)}&venue=${venue}&tf=15&tick=20`,
      { headers: { accept: 'text/event-stream' } });
    /* The stream is left open by design; reading the status is the whole question. */
    say(venue, symbol, 'accepts a live subscription', live.ok, `HTTP ${live.status}`);
    try { await live.body?.cancel(); } catch { /* already closed */ }
    say(venue, symbol, 'its socket is connected', connected.has(symbol),
      connected.has(symbol) ? '' : 'not in /api/live/status');
  }
}

let venue = '';
for (const r of rows) {
  if (r.venue !== venue) { venue = r.venue; console.log(`\n${venue}`); }
  console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.symbol.padEnd(9)} ${r.check.padEnd(30)} ${r.detail}`);
}
console.log(failed
  ? `\n${failed} venue check(s) failed.`
  : `\nAll ${pick.size} venues answer every door.`);
process.exit(failed ? 1 : 0);
