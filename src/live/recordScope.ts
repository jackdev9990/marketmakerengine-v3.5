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
 * WHAT IS DELIBERATELY LEFT OUT: a builder dex listing a coin the core book already lists -
 * `hyna:BTC` beside `BTC`. It is a genuinely different book with genuinely different orderflow,
 * and it turns over four million dollars a day against the core book's seven billion. Somebody who
 * wants it can open it; nobody needs it recorded for ever. A dex ticker the core universe does NOT
 * list is the opposite case - xyz:TSLA, xyz:GOLD, xyz:SP500 - and those are the whole point: a
 * footprint of Tesla and of gold that exists nowhere else, because the venues that list those
 * instruments the ordinary way do not hand out their tape.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol } from '../util/symbolPath.js';

const INFO_URL = 'https://api.hyperliquid.xyz/info';

/* THE FLOORS, AND WHY THEY ARE LOW.
 *
 * COUNTED ON THE LIVE VENUE 2026-08-25 rather than guessed at: 232 core perps and 269 HIP-3
 * markets across ten builder dexes - xyz alone lists 116. Of the HIP-3 books, 142 traded at all
 * in the last day, 111 did more than $100k, 68 more than a million and 58 more than two.
 *
 * The first pass set these at $25M core and $2M dex, which recorded 73 markets and left more than
 * half of the equities and metals THAT ACTUALLY TRADE with no footprint - and an instrument nobody
 * recorded opens as a candle chart, which is the thing this venue was interesting for not being.
 * A stock turning over a few hundred thousand a day prints a few hundred times: it costs almost
 * nothing to record and it is exactly the kind of book somebody opens the tool to look at, because
 * no other tool shows it at all.
 *
 * So the floor is what separates "somebody is trading this" from "nobody is": $100k a day on a
 * builder book, $2M on a core perp. Cost of the whole venue at these numbers, measured rather than
 * modelled - see the note at the top of this file - is a few hundred megabytes of journal a day,
 * against one Binance BTCUSDT tape at 275MB. */
const CORE_MIN_VOL = Number(process.env.HL_TAPE_MIN_VOL ?? 2_000_000);
const DEX_MIN_VOL = Number(process.env.HL_TAPE_DEX_MIN_VOL ?? 100_000);
/* The backstop. Not a budget - it is set well above what qualifies today - but a recorder that
   quietly doubled its own workload because a builder deployed two hundred markets overnight is not
   something to find out about from a disk graph. */
const MAX_MARKETS = Number(process.env.HL_TAPE_MAX ?? 250);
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

  const coreTickers = new Set(core.map((m) => m.symbol));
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
    ...core.filter((m) => m.vol >= CORE_MIN_VOL),
    ...dexMarkets.filter((m) => {
      if (m.vol < DEX_MIN_VOL) return false;
      const bare = m.symbol.includes(':') ? m.symbol.slice(m.symbol.indexOf(':') + 1) : m.symbol;
      return !coreTickers.has(bare);         // a dex's copy of a core coin is not worth a tape
    }),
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
