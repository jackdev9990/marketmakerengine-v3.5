/* Hyperliquid meters /info BY WEIGHT, PER IP - and this process shares that IP with a human.
 *
 * WHAT THIS IS FOR, measured on the owner's own machine on 2026-08-25.
 *
 * app.hyperliquid.xyz had been unusable on his PC for weeks: rate-limit toasts on every panel,
 * the account column empty, orders refused - on every browser, on every IP he tried, while the
 * same wallet on his phone was fine. It reads exactly like a ban on the machine and it is not.
 *
 * The venue publishes an aggregated limit of 1200 weight a minute per IP address. Measured from
 * this checkout with the dev server up: a burst of weight-2 calls was refused after 74 of them,
 * which puts this machine's own steady spend at about 1126 of the 1200. There was nothing left
 * for a browser. The exchange's own site was being starved by our sweep of the exchange.
 *
 * Where it goes is not a mystery either - the liquidation-map sweep alone reads forty accounts
 * every ten seconds (240 light calls a minute, 480 weight) and a third of those accounts get a
 * SECOND call for their resting stops, which is `frontendOpenOrders` at weight TWENTY rather
 * than two. That second call is ten times the price of the first, and the sweep's own arithmetic
 * had always counted it as one request rather than as ten. Eighty of them a minute is 1600
 * weight on its own budget line.
 *
 * So: one accountant for the whole process, holding this process's spend under a ceiling that is
 * deliberately BELOW what the venue allows, so the rest of the address's budget stays free for
 * whoever is sitting at the machine. In production the box has the address to itself and the
 * ceiling is generous. On a development machine it is a quarter of it, because a chart that
 * refreshes a few seconds late costs nothing and a trader who cannot place an order costs the
 * whole point of the project.
 *
 * THE WEIGHTS ARE THE VENUE'S, not ours - hyperliquid.gitbook.io, "Rate limits and user limits":
 *   weight 2   l2Book, allMids, clearinghouseState, orderStatus, spotClearinghouseState,
 *              exchangeStatus
 *   weight 60  userRole
 *   weight 40  the explorer API
 *   weight 20  every other documented info request
 *   plus       an extra per 20 items returned on the paged reads (per 60 on candleSnapshot)
 *
 * The per-item surcharge cannot be known before the response arrives, so the heavy paged reads
 * carry a documented ESTIMATE here rather than a measurement. That is what `npm run verify:hl`
 * is for: it asks the venue itself how much of the address's budget is still free, which is the
 * only number that actually matters and the only one that cannot be argued with.
 */

import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PROD = process.env.NODE_ENV === 'production';

/** The venue's own per-IP aggregate. Not ours to change - it is here to be reasoned against. */
export const VENUE_WEIGHT_PER_MIN = 1200;

/**
 * What THIS process is allowed to spend of it per minute.
 *
 * Production: the box is alone on its address, and the sweeps are the product there. Still short
 * of 1200, so a 429 is our own doing rather than the venue's edge.
 *
 * Development: a third. The other 800 belongs to the browser on the same desk, which needs
 * roughly 600 of them to keep app.hyperliquid.xyz answering while a chart is open.
 */
export const CEILING = Number(process.env.LC_HL_WEIGHT ?? (PROD ? 900 : 400));

/** How long a background request will queue before it is turned away rather than left waiting. */
const BG_MAX_WAIT_MS = Number(process.env.LC_HL_BG_WAIT_MS ?? 15_000);
/* Weight held back from the background lane so a browser read never waits for the window to
   slide. Measured 2026-08-31: with no reserve, the sweep alone spent 1042 of 1050 and a wallet
   page queued 20-45s on its first read; the wallet's own steady spend is well under 100. */
const BG_RESERVE = Number(process.env.LC_HL_BG_RESERVE ?? 200);

const WINDOW_MS = 60_000;

const LIGHT = new Set([
  'l2Book', 'allMids', 'clearinghouseState', 'orderStatus', 'spotClearinghouseState', 'exchangeStatus',
]);

/* The paged reads, and what a typical response costs on top of the base 20. These are estimates,
   stated as estimates: userFills returns up to two thousand rows (a hundred extra), the account
   panels a page or two. Being wrong here shows up in verify:hl as budget we thought we had. */
const PAGED_EXTRA: Record<string, number> = {
  userFills: 100,
  userFillsByTime: 25,
  recentTrades: 5,
  historicalOrders: 25,
  fundingHistory: 25,
  userFunding: 25,
  nonUserFundingUpdates: 25,
  twapHistory: 5,
  userTwapSliceFills: 25,
  userTwapSliceFillsByTime: 25,
  delegatorHistory: 5,
  delegatorRewards: 5,
  validatorStats: 5,
  candleSnapshot: 8,
};

export type Priority = 'live' | 'background';

/** Is this a Hyperliquid request that the venue meters against our address? */
export function isMeteredHl(url: string): boolean {
  return /^https:\/\/api(-ui)?\.hyperliquid\.xyz\//.test(url)
    || /^https:\/\/api\.hyperliquid-testnet\.xyz\//.test(url);
}

/** The venue's weight for one /info call, from the question in its body. */
export function weightOf(url: string, body: unknown): number {
  if (/\/explorer/.test(url)) return 40;
  let type = '';
  if (typeof body === 'string') {
    try {
      type = String((JSON.parse(body) as { type?: unknown })?.type ?? '');
    } catch {
      type = '';
    }
  }
  if (!type) return 20;
  if (type === 'userRole') return 60;
  const base = LIGHT.has(type) ? 2 : 20;
  return base + (PAGED_EXTRA[type] ?? 0);
}

/* ---------------------------------------------------------------- THE MACHINE'S SHARE
 *
 * THE CEILING IS THE MACHINE'S, NOT THIS PROCESS'S, and that distinction is the whole reason this
 * section exists. A per-process ceiling holds exactly as long as there is one process: this
 * checkout is worked in by about ten sessions, each of which starts a dev server and few of which
 * stop one, and three servers at four hundred apiece is the venue's entire 1200 all over again.
 * The UPSTREAM guard already stops a second server from opening FEEDS, but it still serves
 * whatever a browser asks it for, and those asks are metered against the same address.
 *
 * So every process publishes what it has spent in the last minute to one directory on the machine,
 * and takes as its own allowance the ceiling MINUS what the others report. One file per pid,
 * written at most once a second, read at most once a second; a file nobody has touched for eight
 * seconds is a dead process and does not count. Ten sessions therefore share four hundred rather
 * than each claiming it.
 *
 * IT FAILS OPEN. An unreadable directory means no rivals rather than no allowance, because being
 * wrong that way costs some of the browser's headroom for a minute, and being wrong the other way
 * would silently stop the only server on the machine from asking the venue anything at all. The
 * measurement that matters is `npm run verify:hl`, which asks the venue rather than this file.
 */
const LEDGER_DIR = join(tmpdir(), 'lc-hl-weight');
const LEDGER_FILE = join(LEDGER_DIR, `${process.pid}.json`);
/* A process is never squeezed to nothing by its neighbours - it would deadlock behind a rival
   that is spending everything and never yield a single live request. */
const MIN_SLICE = Number(process.env.LC_HL_MIN_SLICE ?? 60);
const LEDGER_STALE_MS = 8_000;
const LEDGER_EVERY_MS = 250;
/* Time alone is not enough. Two processes starting together will each BURST a whole minute's
   allowance inside one publishing interval - measured, 820 of a 400 ceiling - because neither has
   said anything yet. So a step in spend publishes immediately whatever the clock says. */
const LEDGER_STEP = Math.max(20, Math.round(CEILING * 0.05));

let lastPublish = 0;
let lastPublished = 0;
let lastRead = 0;
let lastReadSpend = 0;
let othersCache = 0;

function publish(now: number, mine: number): void {
  if (now - lastPublish < LEDGER_EVERY_MS && Math.abs(mine - lastPublished) < LEDGER_STEP) return;
  lastPublish = now;
  lastPublished = mine;
  try {
    mkdirSync(LEDGER_DIR, { recursive: true });
    writeFileSync(LEDGER_FILE, JSON.stringify({ pid: process.pid, at: now, spent: mine }));
  } catch {
    /* fails open: a machine that will not let us write a temp file still gets to trade */
  }
}

/** What every OTHER process on this machine says it has spent in the last minute.
 *
 * Re-read on a step in OUR OWN spend as well as on the clock, for the same reason publishing is:
 * two processes that start together and read once every quarter second will each have spent a
 * whole ceiling before either learns the other exists. */
function othersSpent(now: number, mine = 0): number {
  if (now - lastRead < LEDGER_EVERY_MS && Math.abs(mine - lastReadSpend) < LEDGER_STEP) return othersCache;
  lastRead = now;
  lastReadSpend = mine;
  let sum = 0;
  try {
    for (const name of readdirSync(LEDGER_DIR)) {
      if (name === `${process.pid}.json`) continue;
      const file = join(LEDGER_DIR, name);
      let row: { at?: number; spent?: number };
      try {
        row = JSON.parse(readFileSync(file, 'utf8')) as typeof row;
      } catch {
        continue;
      }
      const at = Number(row?.at ?? 0);
      /* Long dead: clear it out so the directory does not grow a file per dev server ever run. */
      if (now - at > WINDOW_MS) {
        try { unlinkSync(file); } catch { /* another process got there first */ }
        continue;
      }
      if (now - at <= LEDGER_STALE_MS) sum += Math.max(0, Number(row?.spent ?? 0));
    }
  } catch {
    /* no directory yet, or no permission: no rivals */
  }
  othersCache = sum;
  return sum;
}

/** This process's allowance right now: the machine's ceiling, less what the neighbours are using. */
function allowance(now: number, mine = 0): number {
  return Math.max(MIN_SLICE, CEILING - othersSpent(now, mine));
}

interface Spend { at: number; w: number }
interface Waiter { w: number; at: number; type: string; resolve: (ok: boolean) => void }

const spends: Spend[] = [];
const queues: Record<Priority, Waiter[]> = { live: [], background: [] };
let pumpTimer: NodeJS.Timeout | null = null;
let turnedAway = 0;
let queuedTotal = 0;
const byType = new Map<string, number>();

function trim(now: number): void {
  while (spends.length && now - (spends[0]?.at ?? now) >= WINDOW_MS) spends.shift();
}

/** Weight spent in the last minute. */
export function spent(now = Date.now()): number {
  trim(now);
  let sum = 0;
  for (const s of spends) sum += s.w;
  return sum;
}

function charge(w: number, type: string): void {
  const now = Date.now();
  spends.push({ at: now, w });
  byType.set(type, (byType.get(type) ?? 0) + w);
  publish(now, spent(now));
}

function pump(): void {
  const now = Date.now();
  trim(now);
  for (const p of ['live', 'background'] as const) {
    const q = queues[p];
    /* The background lane stops at the ceiling MINUS the live reserve; the live lane may spend
       the whole ceiling. Same rule, two caps. */
    const cap = allowance(now, spent(now)) - (p === 'background' ? BG_RESERVE : 0);
    for (let head = q[0]; head && spent(now) + head.w <= cap; head = q[0]) {
      q.shift();
      charge(head.w, head.type);
      head.resolve(true);
    }
  }
  /* Background callers are not left holding a request the sweep could simply make next pass. */
  const bg = queues.background;
  for (let i = bg.length - 1; i >= 0; i--) {
    const w = bg[i];
    if (w && now - w.at >= BG_MAX_WAIT_MS) {
      bg.splice(i, 1);
      turnedAway++;
      w.resolve(false);
    }
  }
  schedule();
}

function schedule(): void {
  if (pumpTimer) {
    clearTimeout(pumpTimer);
    pumpTimer = null;
  }
  if (!queues.live.length && !queues.background.length) return;
  /* The next moment anything can change is when the oldest spend leaves the window. */
  const oldest = spends[0]?.at ?? Date.now();
  const wait = Math.max(25, oldest + WINDOW_MS - Date.now() + 5);
  pumpTimer = setTimeout(pump, Math.min(wait, BG_MAX_WAIT_MS));
  pumpTimer.unref?.();
}

/**
 * Ask for `w` weight. Resolves true when it has been charged and the call may go out.
 * A background call resolves FALSE if the budget stays full for longer than it is worth waiting.
 */
export function acquire(w: number, priority: Priority, type = 'other'): Promise<boolean> {
  const now = Date.now();
  const mine = spent(now);
  const fastCap = allowance(now, mine) - (priority === 'background' ? BG_RESERVE : 0);
  if (mine + w <= fastCap && !queues.live.length && !queues.background.length) {
    charge(w, type);
    return Promise.resolve(true);
  }
  queuedTotal++;
  return new Promise<boolean>((resolve) => {
    queues[priority].push({ w, at: now, type, resolve });
    schedule();
  });
}

export interface HlBudgetStats {
  ceiling: number;
  /** what other processes on this machine are spending of the same ceiling */
  others: number;
  /** what is left of the ceiling for THIS process right now */
  allowance: number;
  venue: number;
  spentLastMin: number;
  freeForOthers: number;
  waitingLive: number;
  waitingBackground: number;
  queuedTotal: number;
  turnedAway: number;
  byType: Record<string, number>;
}

export function hlBudgetStats(): HlBudgetStats {
  const now = Date.now();
  const s = spent(now);
  const others = othersSpent(now, s);
  return {
    ceiling: CEILING,
    others,
    allowance: Math.max(MIN_SLICE, CEILING - others),
    venue: VENUE_WEIGHT_PER_MIN,
    spentLastMin: s,
    freeForOthers: Math.max(0, VENUE_WEIGHT_PER_MIN - s - others),
    waitingLive: queues.live.length,
    waitingBackground: queues.background.length,
    queuedTotal,
    turnedAway,
    byType: Object.fromEntries([...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)),
  };
}

let installed = false;

/**
 * Put every Hyperliquid call in this process behind the accountant.
 *
 * It wraps `fetch` rather than editing ten call sites, and that is deliberate: a budget that can
 * be bypassed by the next module somebody writes is not a budget. The eleventh call site is
 * covered the day it is written.
 *
 * A caller that is background - a sweep, a catch-up, anything nobody is waiting on - says so with
 * an `x-lc-hl: background` header, which is stripped before the request goes out. Everything else
 * is treated as something a browser is waiting for and is never turned away.
 */
export function installHlBudget(): void {
  if (installed) return;
  installed = true;
  const real = globalThis.fetch.bind(globalThis);

  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input
      : input instanceof URL ? input.href : String(input?.url ?? '');
    if (!isMeteredHl(url)) return real(input, init);

    const headers = new Headers(init?.headers ?? (typeof input === 'object' ? input?.headers : undefined));
    const priority: Priority = headers.get('x-lc-hl') === 'background' ? 'background' : 'live';
    if (headers.has('x-lc-hl')) headers.delete('x-lc-hl');

    const body = typeof init?.body === 'string' ? init.body : undefined;
    let type = '';
    if (body) {
      try {
        type = String((JSON.parse(body) as { type?: unknown })?.type ?? '');
      } catch {
        /* not JSON: it is charged at the default weight below */
      }
    }
    const w = weightOf(url, body);

    const ok = await acquire(w, priority, type || 'other');
    if (!ok) {
      /* The venue's own refusal, spoken locally. Every caller in this repo already knows what a
         429 means and backs off on one; this way they back off BEFORE spending the address's
         budget rather than after. */
      return new Response(JSON.stringify({ error: 'local hyperliquid weight budget' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'x-lc-hl-budget': 'local' },
      });
    }
    const next = init ? { ...init, headers } : { headers };
    return real(input, next);
  }) as typeof fetch;

  /* The ledger entry is this process's claim on the machine's share, so it goes when it does. */
  const forget = () => { try { unlinkSync(LEDGER_FILE); } catch { /* already gone */ } };
  process.once('exit', forget);
  process.once('SIGTERM', forget);
  process.once('SIGINT', forget);
  publish(Date.now(), 0);

  console.log(`  HL weight budget: ${CEILING}/min of the venue's ${VENUE_WEIGHT_PER_MIN}/min per IP`
    + (PROD ? '' : ' (dev ceiling - the rest is left for the browser on this machine)'));
}
