/**
 * WHAT TO RECORD ON A VENUE THAT PUBLISHES NO ARCHIVE.
 *
 * Every other venue here bootstraps itself: somebody opens an instrument, the picker downloads its
 * day files, a folder appears under data/bars, and the recorder adopts it on the next sweep. The
 * archive is what creates the dataset and the tape only keeps it current.
 *
 * Hyperliquid has no archive, so that loop never starts. No folder, nothing recorded; nothing
 * recorded, no folder. The dataset has to be declared rather than discovered, and this is where it
 * is declared - once at boot, from the venue's own numbers rather than from a list of tickers
 * typed into a source file, because a typed list is wrong the week a builder deploys a new dex.
 *
 * WHAT IT COSTS, measured on the live socket over ninety seconds before any of this was written:
 * sixteen markets - the six largest perps and ten HIP-3 names - came to 47 prints a second and
 * 185 MB of journal a day, BTC included. One Binance BTCUSDT tape costs more than all sixteen
 * together. So the floors below are set to catch everything that actually trades rather than to
 * ration a scarce resource; the cap exists for the day a builder deploys four hundred markets.
 *
 * WHY THE HIP-3 SIDE IS THE POINT: xyz:TSLA, xyz:GOLD, xyz:SP500 - a footprint of Tesla and of
 * gold that exists nowhere else, because the venues that list those instruments the ordinary way
 * do not hand out their tape.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol } from '../util/symbolPath.js';

const INFO_URL = 'https://api.hyperliquid.xyz/info';

/* THE FLOOR IS "DOES IT TRADE AT ALL", and nothing above that.
 *
 * COUNTED ON THE LIVE VENUE 2026-08-25 rather than guessed at: 232 core perps and 269 HIP-3
 * markets across ten builder dexes - xyz alone lists 116. Of the HIP-3 books, 142 printed
 * something in the last day; the other 127 printed nothing at all.
 *
 * Two earlier passes set money floors - $25M/$2M, then $2M/$100k - and both were wrong in the same
 * direction. A stock turning over fifty thousand dollars a day prints a few dozen times: it costs
 * a websocket subscription and a few kilobytes, and it is precisely the book somebody opens this
 * tool to look at, because NO OTHER TOOL SHOWS IT. Rationing that to save bytes on a box at 11% of
 * its disk was saving the wrong thing. His call, in his words: "I want to add all the Hyperliquid
 * stocks and commodities and crypto pairs."
 *
 * So the only floor left is zero turnover, and it is not a budget - it is that a market with no
 * trades has no tape to record. Those are dropped from the catalogue too, so they are not in the
 * picker either; an instrument that opens an empty chart is worse than one that is absent.
 *
 * A DEX'S COPY OF A CORE COIN IS NOW KEPT AS WELL - `hyna:BTC` beside `BTC`. It was excluded as a
 * duplicate, and it is not one: different book, different builder, different orderflow, and the
 * picker tells them apart by their dex. "All" means all.
 *
 * WHAT IT COSTS. Measured on the live socket: sixteen markets including BTC came to 47 prints a
 * second and 185MB of journal a day, and the seventy-three-market install ran at 290MB. Everything
 * added past that point is in the tail - the whole venue is a few hundred megabytes a day, against
 * 275MB for one Binance BTCUSDT tape. The subscriptions are the other resource, and Hyperliquid
 * allows a thousand per IP; this asks for about three hundred and twenty. */
const CORE_MIN_VOL = Number(process.env.HL_TAPE_MIN_VOL ?? 0);
const DEX_MIN_VOL = Number(process.env.HL_TAPE_DEX_MIN_VOL ?? 0);
/* Set above the whole venue (501 markets today) so it never silently trims what he asked for, and
   low enough to be a real backstop the day a builder deploys a thousand. */
const MAX_MARKETS = Number(process.env.HL_TAPE_MAX ?? 700);
/* A market with no turnover has no tape. Not a budget - there is nothing to record. */
const MIN_TRADED = 1;

/* An explicit list wins, for a box that must record one book and nothing else. Empty means ASK. */
const EXPLICIT = String(process.env.HL_TAPE_SYMBOLS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export interface RecordSeed {
  venue: string;
  symbol: string;
  /** The base grid this symbol's bars are stored on. */
  tick: number;
}

async function hlInfo(body: unknown): Promise<any> {
  const res = await fetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`hyperliquid info ${res.status}`);
  return res.json();
}

/* THE STEP HYPERLIQUID PRICES IN, which is not a constant and is why this venue has no entry in
 * venues/instrumentTick.ts.
 *
 * A price there carries at most five significant figures AND at most (6 - szDecimals) decimals,
 * whichever is coarser. So BTC at 79,006 steps by a dollar while SOL at 130 steps by a cent, and
 * the same instrument's step changes when its price crosses a decade.
 *
 * The warehouse needs ONE number: the base grid a symbol's bars are stored on, chosen when the
 * dataset is created. Storing finer than the venue prices would be inventing rows that can never
 * be filled - nine empty ladder rungs between every pair of real ones, and ten times the cells on
 * disk - so the grid is the venue's own step at today's price. A grid is a floor, not a promise:
 * if the price later crosses into a decade that ticks coarser, prints land on every tenth row and
 * nothing is lost. Crossing the other way is the case that loses resolution, and it is a rebuild
 * of that symbol's grid rather than something to guess at in advance.
 */
export function hlTick(markPx: number, szDecimals: number): number {
  if (!(markPx > 0)) return 0.01;
  const sigExp = Math.floor(Math.log10(markPx)) - 4;   // five significant figures
  const decExp = szDecimals - 6;                       // at most (6 - szDecimals) decimals
  /* Never finer than a millionth: below that the exponent notation leaks into the directory name
     (`t1e-7_1m`), which the dataset parser does not read as a number. */
  const exp = Math.max(-6, Math.max(sigExp, decExp));
  return Number(`1e${exp}`);
}

/** The dataset directory name a tick produces, without exponent notation. */
export function gridLabel(tick: number): string {
  return `t${tick.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}_1m`;
}

interface HlMarket { symbol: string; tick: number; vol: number }

/** Every market on one book, with its turnover and the step it prices in. */
async function marketsOn(dex: string): Promise<HlMarket[]> {
  const [meta, ctxs] = await hlInfo(
    dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' },
  ) as [{ universe: Array<{ name: string; szDecimals: number }> }, Array<Record<string, unknown>>];
  const out: HlMarket[] = [];
  (meta?.universe ?? []).forEach((u, i) => {
    const ctx = ctxs?.[i];
    if (!u?.name || !ctx) return;
    const markPx = Number(ctx.markPx);
    const vol = Number(ctx.dayNtlVlm);
    if (!(markPx > 0)) return;
    out.push({
      symbol: u.name,
      tick: hlTick(markPx, Number(u.szDecimals) || 0),
      vol: Number.isFinite(vol) ? vol : 0,
    });
  });
  return out;
}

/** The builder dexes the venue currently lists. `perpDexs` answers with a null for core first. */
async function dexNames(): Promise<string[]> {
  const dexs = await hlInfo({ type: 'perpDexs' }) as Array<{ name?: string } | null>;
  return (dexs || []).map((d) => d?.name).filter((n): n is string => !!n);
}

/**
 * The Hyperliquid markets this install keeps a tape for.
 *
 * Failure-soft by construction: a venue that will not answer means no seeds this boot, which costs
 * the tape whatever it would have recorded until the next restart. It must never take the recorder
 * down with it - the four venues that DO have archives are the ones people are watching.
 */
export async function hyperliquidSeeds(): Promise<RecordSeed[]> {
  let core: HlMarket[] = [];
  try {
    core = await marketsOn('');
  } catch (e) {
    console.warn(`[recorder] hyperliquid core universe unavailable: ${(e as Error).message}`);
    return [];
  }

  const dexMarkets: HlMarket[] = [];
  try {
    for (const dex of await dexNames()) {
      try {
        dexMarkets.push(...await marketsOn(dex));
      } catch {
        /* one builder's book being unreachable is not a reason to skip the others */
      }
    }
  } catch (e) {
    console.warn(`[recorder] hyperliquid dex list unavailable: ${(e as Error).message}`);
  }

  const seed = (m: HlMarket): RecordSeed => ({ venue: 'hyperliquid', symbol: m.symbol, tick: m.tick });

  if (EXPLICIT.length) {
    const wanted = new Set(EXPLICIT);
    return [...core, ...dexMarkets].filter((m) => wanted.has(m.symbol)).map(seed);
  }

  const keep = [
    ...core.filter((m) => m.vol >= Math.max(CORE_MIN_VOL, MIN_TRADED)),
    ...dexMarkets.filter((m) => m.vol >= Math.max(DEX_MIN_VOL, MIN_TRADED)),
  ];
  /* Ranked so the cap, if it ever bites, drops the smallest book rather than an arbitrary one. */
  keep.sort((a, b) => b.vol - a.vol);
  const capped = keep.slice(0, MAX_MARKETS);
  if (keep.length > capped.length) {
    console.warn(`[recorder] hyperliquid: ${keep.length} markets qualify, recording the largest ${capped.length}`);
  }
  return capped.map(seed);
}

/**
 * Make sure a seed has somewhere to be folded into.
 *
 * A journal is folded into whatever grids the symbol already has on disk (importTape's
 * datasetKeysFor), so a symbol with a tape and no grid records every print and builds nothing out
 * of them. On the archive venues the backfill creates that folder; here nothing does, so the empty
 * grid IS the declaration. Returns true when it had to create one, which is worth a log line: it
 * happens once per instrument, ever.
 */
export function ensureGrid(seed: RecordSeed): boolean {
  const dir = join('data', 'bars', seed.venue, fsSymbol(seed.symbol), gridLabel(seed.tick));
  if (existsSync(dir)) return false;
  mkdirSync(dir, { recursive: true });
  return true;
}
