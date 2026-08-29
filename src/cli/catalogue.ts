/**
 * Refresh the venue/symbol catalogue that drives the picker.
 *
 *   npm run catalogue                     rebuild data/catalogue.json, report what each venue has
 *   npm run catalogue -- --starts         resolve archive starts for the curated pairs and print a
 *                                         paste-ready DEFAULT_PAIRS literal for venues/catalogue.ts
 *   npm run catalogue -- --verify         HEAD-check every baked DEFAULT_PAIRS start: the start day
 *                                         must exist and the day before it must not
 *   npm run catalogue -- --probe bybit inverse BTCUSD
 *                                         binary-search one symbol's first published day
 *
 * The default run is 9 HTTP requests. `--starts` is one request per (venue, symbol) row, run at
 * concurrency 2 so the per-host limiter in util/http.ts stays comfortably inside Bybit's budget.
 */
import {
  CATALOGUE_PATH,
  CURATED_BASES,
  DEFAULT_PAIRS,
  archiveDayExists,
  curatedCandidates,
  loadCatalogue,
  probeArchiveStart,
  resolveArchiveRanges,
  type CataloguePair,
  type MarketKind,
  type SymbolListing,
  type VenueId,
} from '../venues/catalogue.js';
import { HttpGaveUp } from '../util/http.js';

const args = process.argv.slice(2);
const has = (flag: string): boolean => args.includes(flag);
const fmtInt = (n: number): string => n.toLocaleString('en-US');

/* Every venue discovery returns, so the table cannot quietly omit one. It listed three while the
   catalogue carried four, and the day Hyperliquid's 320 instruments went missing from a rebuild
   this report said nothing was wrong - the row that would have shown a zero was not printed. */
const VENUES: VenueId[] = ['bybit', 'binance', 'coinbase', 'hyperliquid'];
const MARKETS: MarketKind[] = ['inverse', 'linear', 'spot', 'other'];

async function report(): Promise<void> {
  const t0 = Date.now();
  const cat = await loadCatalogue({ refresh: true });

  console.log(`[catalogue] fetched ${cat.fetchedAt} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`[catalogue] wrote ${CATALOGUE_PATH} (${fmtInt(cat.symbols.length)} symbols)\n`);

  // Market columns count perpetuals and dated contracts together; `dated` then says how many of
  // those are expiring contracts, which the picker hides by default.
  console.log(['venue   '.padEnd(9), ...MARKETS.map((m) => m.padStart(9)), 'dated'.padStart(9), 'total'.padStart(9)].join(' '));
  for (const v of VENUES) {
    const cells = MARKETS.map((m) =>
      fmtInt((cat.counts[`${v}:${m}`] ?? 0) + (cat.counts[`${v}:${m}:dated`] ?? 0)).padStart(9),
    );
    const dated = MARKETS.reduce((n, m) => n + (cat.counts[`${v}:${m}:dated`] ?? 0), 0);
    console.log(
      [v.padEnd(9), ...cells, fmtInt(dated).padStart(9), fmtInt(cat.counts[v] ?? 0).padStart(9)].join(' '),
    );
  }

  console.log('');
  for (const [reason, n] of Object.entries(cat.dropped)) {
    if (n > 0) console.log(`[catalogue] dropped ${fmtInt(n)} ${reason}`);
  }
  const noArchive = cat.symbols.filter((s) => !s.hasArchive).length;
  console.log(`[catalogue] ${fmtInt(noArchive)} symbols have no bulk archive (live/REST only)`);
}

/** Resolve archive coverage for the curated bases and print the constant to paste back. */
async function starts(): Promise<void> {
  const pairs: CataloguePair[] = [];

  for (const base of CURATED_BASES) {
    const resolved = await resolveArchiveRanges(curatedCandidates(base), 2);
    // Keep only rows the venue really carries: an archive row needs a start date, and a
    // Coinbase row needs REST history. A missing row here is a real gap, not an oversight -
    // e.g. BNB has no Bybit inverse contract and HYPE has no Binance COIN-M or spot listing.
    const venues = resolved.filter((r) =>
      r.hasArchive ? r.archiveStart !== null : r.historyStart != null,
    );
    pairs.push({ id: `${base}-USD`, base, quote: 'USD', venues });

    for (const r of venues) {
      const span = r.hasArchive ? `${r.archiveStart} -> ${r.archiveEnd ?? 'yesterday'}` : `REST from ${r.historyStart}`;
      console.log(`  ${base.padEnd(5)} ${r.venue.padEnd(9)} ${r.market.padEnd(8)} ${r.symbol.padEnd(14)} ${span}`);
    }
    const missing = resolved.length - venues.length;
    if (missing > 0) console.log(`  ${base.padEnd(5)} (${missing} venue rows not carried)`);
  }

  console.log('\n// ---- paste into src/venues/catalogue.ts ----');
  console.log(`export const DEFAULT_PAIRS: readonly CataloguePair[] = ${literal(pairs)};`);
}

/** Emit the pairs as compact, deterministic TypeScript rather than JSON. */
function literal(pairs: readonly CataloguePair[]): string {
  const row = (v: SymbolListing): string => {
    const parts = [
      `venue: '${v.venue}'`,
      `market: '${v.market}'`,
      `symbol: '${v.symbol}'`,
      `hasArchive: ${v.hasArchive}`,
      `archiveStart: ${v.archiveStart === null ? 'null' : `'${v.archiveStart}'`}`,
    ];
    if (v.sizeUnit) parts.push(`sizeUnit: '${v.sizeUnit}'`);
    if (v.historyStart) parts.push(`historyStart: '${v.historyStart}'`);
    return `      { ${parts.join(', ')} },`;
  };
  const body = pairs
    .map(
      (p) =>
        `  {\n    id: '${p.id}',\n    base: '${p.base}',\n    quote: '${p.quote}',\n` +
        `    venues: [\n${p.venues.map(row).join('\n')}\n    ],\n  },`,
    )
    .join('\n');
  return `[\n${body}\n]`;
}

/**
 * Confirm the baked dates are the real boundary: `archiveStart` must exist and the day before it
 * must not. A 403 storm throws out of here rather than being read as "missing" - see util/http.ts.
 */
async function verify(): Promise<void> {
  if (DEFAULT_PAIRS.length === 0) {
    console.log('[catalogue] DEFAULT_PAIRS is empty - run `npm run catalogue -- --starts` first');
    return;
  }
  let checked = 0;
  let bad = 0;
  for (const pair of DEFAULT_PAIRS) {
    for (const v of pair.venues) {
      if (!v.hasArchive || v.archiveStart === null) continue;
      const prev = new Date(`${v.archiveStart}T00:00:00Z`);
      prev.setUTCDate(prev.getUTCDate() - 1);
      const before = prev.toISOString().slice(0, 10);
      const [onStart, onBefore] = [
        await archiveDayExists(v, v.archiveStart),
        await archiveDayExists(v, before),
      ];
      checked++;
      const ok = onStart && !onBefore;
      if (!ok) bad++;
      console.log(
        `  ${ok ? 'ok  ' : 'BAD '} ${v.venue.padEnd(9)} ${v.market.padEnd(8)} ${v.symbol.padEnd(14)}` +
          ` ${v.archiveStart} present=${onStart} previousDay=${onBefore}`,
      );
    }
  }
  console.log(`\n[catalogue] verified ${checked} archive starts, ${bad} wrong`);
  if (bad > 0) process.exitCode = 1;
}

/** Exercise the binary-search fallback on one symbol. */
async function probe(): Promise<void> {
  const i = args.indexOf('--probe');
  const venue = args[i + 1] as VenueId | undefined;
  const market = args[i + 2] as MarketKind | undefined;
  const symbol = args[i + 3];
  // Validated rather than cast: an unrecognised venue or market would resolve no archive path at
  // all and print `archiveStart=none`, which reads exactly like "this symbol has no archive". A
  // typo must never be reported as an absence - the same rule util/http.ts applies to 403s.
  if (!venue || !market || !symbol || !VENUES.includes(venue) || !MARKETS.includes(market)) {
    console.error(`usage: npm run catalogue -- --probe <${VENUES.join('|')}> <${MARKETS.join('|')}> <symbol>`);
    process.exitCode = 1;
    return;
  }
  if (venue === 'coinbase') {
    console.error('[catalogue] coinbase publishes no bulk archive - there is nothing to probe.');
    console.error('[catalogue] its REST history start comes from probeCoinbaseHistoryStart().');
    process.exitCode = 1;
    return;
  }
  const t0 = Date.now();
  const start = await probeArchiveStart({ venue, market, symbol });
  console.log(
    `[catalogue] ${venue}:${market}:${symbol} archiveStart=${start ?? 'none'} ` +
      `(${((Date.now() - t0) / 1000).toFixed(1)}s)`,
  );
}

async function main(): Promise<void> {
  if (has('--probe')) return probe();
  if (has('--verify')) return verify();
  if (has('--starts')) return starts();
  return report();
}

main().catch((e) => {
  if (e instanceof HttpGaveUp) {
    // Never fall back to "assume absent" - a throttled host means the answer is unknown.
    console.error(`[catalogue] ${e.message}`);
    console.error('[catalogue] host is throttling; wait a few minutes and re-run.');
    process.exit(1);
  }
  console.error(e);
  process.exit(1);
});
