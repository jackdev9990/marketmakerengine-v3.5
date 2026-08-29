/* LARGE DEPOSITS, WATCHED WHERE THEY ACTUALLY LAND.
 *
 * The reference channel prints six to ten of these a day - "Large Deposit - $3.17M by Wintermute
 * #1" - and this feed was printing one. Two earlier readings were both wrong and both worth
 * writing down, because each cost a day:
 *
 *   1. THE ARBITRUM BRIDGE IS NOT WHERE MOST OF THEM ARE. src/live/hlChain.ts polls every USDC
 *      transfer into Hyperliquid's bridge contract, which is exact and complete for what it covers.
 *      Replayed over one of their six-and-a-half hour windows it found EXACTLY ONE transfer over
 *      $2.5M - their 17:52 row, the only one of nine that carried an arbiscan link. The other eight
 *      never touched Arbitrum.
 *   2. A BALANCE JUMP IS NOT IT EITHER. The obvious fix - watch account value in the map's sweep
 *      and publish the steps up - cannot see them: Wintermute #1 holds a PERP BALANCE OF ZERO and
 *      no positions. The money arrives and leaves the same minute, and it is not on the
 *      leaderboard the sweep is built from, so no poll of ours would ever look at it.
 *
 * What is left is the only thing that can be true: they watch specific ACCOUNTS, and read each
 * one's ledger. The venue publishes `userNonFundingLedgerUpdates` per address - every deposit,
 * withdrawal and internal transfer, in and out, whatever the balance does afterwards - and a
 * pass-through wallet's ledger names the arrival even though its balance never holds it.
 *
 * SO THIS IS A WATCHLIST, AND IT GROWS ITSELF. It is seeded with the desks whose deposits this
 * feed has actually seen published, and every address that turns up on the receiving end of a
 * large arrival - through this watcher or through the bridge - is added and watched from then on.
 * A desk that starts funding a new wallet is caught the first time that wallet is named.
 *
 * Bounded on purpose: a fixed number of addresses, one read each per pass, one request a second.
 * At the default that is under twenty requests a minute against a detector already running at two
 * hundred, and it is the cheapest coverage in this file - a handful of rows a day that the tape
 * cannot see at all.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hlFetch } from '../liqmap/hl.js';

const INFO_URL = 'https://api.hyperliquid.xyz/info';

/** The floor their own rows sit at: the smallest they published in three windows was $2.52M. */
const DEPOSIT_USD = Number(process.env.HL_DESK_DEPOSIT_USD ?? 2_500_000);
/** How often the whole list is walked. Their rows arrive minutes apart, not seconds. */
const PASS_MS = Number(process.env.HL_DESK_PASS_MS ?? 180_000);
/** One address at a time, with a gap: a watchlist is not a reason to burst at the venue. */
const GAP_MS = Number(process.env.HL_DESK_GAP_MS ?? 1_000);
/** The list cannot grow without bound - the newest arrivals win, the quietest are dropped. */
const MAX_WATCHED = Number(process.env.HL_DESK_MAX ?? 60);
/* A ledger row older than this is history, not news: the watcher publishes what happened since it
   last looked, and after a restart it looks back far enough to cover one missed pass. */
const REACH_MS = Number(process.env.HL_DESK_REACH_MS ?? 10 * 60_000);

/* The desks this feed has actually seen deposit, kept on disk so a restart does not start blind.
   Seeded with the three the reference named in the forwarded windows; everything else is learned. */
const SEED = [
  '0xecb63caa47c7c4e77f60f1ce858cf28dc2b82b00',
  '0x5b5d51203a0f9079f8aeb098a6523a13f298c060',
  '0x87f9cd15f5050a9283b8896300f7c8cf69ece2cf',
];
const FILE = join('data', 'desks.json');

export interface DeskDeposit {
  ts: number;
  coin: string;
  side: 'long';
  size: number;
  usd: number;
  address: string;
  from: string;
  method: string;
  kind: 'deposit';
  price: number;
  hash: string;
}

const status = {
  watched: 0, passes: 0, reads: 0, published: 0, errors: 0, lastErrStatus: 0, added: 0,
};

/** address -> the last ledger time published for it, so a pass only ever looks forward. */
const seenAt = new Map<string, number>();
const watched: string[] = [];
let handler: ((d: DeskDeposit) => void) | null = null;
let started = false;

function load(): void {
  for (const a of SEED) watched.push(a.toLowerCase());
  try {
    const raw = JSON.parse(readFileSync(FILE, 'utf8')) as unknown;
    if (Array.isArray(raw)) {
      for (const a of raw) {
        const s = String(a).toLowerCase();
        if (/^0x[0-9a-f]{40}$/.test(s) && !watched.includes(s)) watched.push(s);
      }
    }
  } catch { /* first run: the seed is the list */ }
  status.watched = watched.length;
}

function save(): void {
  try {
    if (!existsSync(dirname(FILE))) mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(watched.slice(-MAX_WATCHED)));
  } catch { /* read-only disk: the list still stands for this process */ }
}

/**
 * Watch this address from now on. Called with whoever receives a large arrival, so the list grows
 * to cover the desks this market actually has rather than the ones a constant was written with.
 */
export function watchDesk(address: string): void {
  const a = String(address ?? '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a) || watched.includes(a)) return;
  watched.push(a);
  while (watched.length > MAX_WATCHED) {
    const gone = watched.shift();
    if (gone) seenAt.delete(gone);
  }
  status.added++;
  status.watched = watched.length;
  save();
}

/** Everything the venue's ledger calls an arrival. A withdrawal is the same row pointing out. */
const INCOMING = /^(deposit|accountClassTransfer|internalTransfer|spotTransfer|subAccountTransfer|vaultWithdraw|send)$/i;

async function readOne(address: string): Promise<void> {
  const since = seenAt.get(address) ?? Date.now() - REACH_MS;
  status.reads++;
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'userNonFundingLedgerUpdates', user: address, startTime: since }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) { status.errors++; return; }
  const rows = await res.json() as Array<Record<string, any>>;
  if (!Array.isArray(rows)) { status.errors++; return; }
  let newest = since;
  for (const r of rows) {
    const ts = Number(r.time) || 0;
    if (ts > newest) newest = ts;
    if (ts <= since) continue;
    const d = r.delta ?? {};
    const type = String(d.type ?? '');
    if (!INCOMING.test(type)) continue;
    /* THE DIRECTION IS THE WHOLE ROW. A `send` names both ends and this address can be either of
       them; publishing an outgoing million as an arrival would be worse than missing it. */
    const to = String(d.destination ?? '').toLowerCase();
    if (to && to !== address) continue;
    const usd = Number(d.usdc ?? d.amount ?? d.usdcValue);
    if (!Number.isFinite(usd) || usd < DEPOSIT_USD) continue;
    status.published++;
    handler?.({
      ts,
      coin: String(d.token ?? 'USDC'),
      side: 'long',
      size: usd,
      usd,
      address,
      from: String(d.user ?? ''),
      method: 'desk',
      kind: 'deposit',
      price: 1,
      hash: String(r.hash ?? ''),
    });
    /* Whoever sent it is worth watching too - the other end of a desk's transfer is usually the
       desk's other wallet, which is where the next one comes from. */
    if (d.user) watchDesk(String(d.user));
  }
  seenAt.set(address, newest);
}

async function pass(): Promise<void> {
  status.passes++;
  for (const a of [...watched]) {
    try {
      await readOne(a);
    } catch {
      status.errors++;
    }
    await new Promise((r) => setTimeout(r, GAP_MS));
  }
}

/** Start watching. Safe to call more than once. */
export function startHlDeposits(onDeposit: (d: DeskDeposit) => void): void {
  if (started) return;
  started = true;
  handler = onDeposit;
  load();
  setTimeout(() => void pass(), 20_000).unref?.();
  setInterval(() => void pass(), PASS_MS).unref?.();
}

export const hlDepositsStatus = () => ({ ...status });
