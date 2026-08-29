/* HYPE STAKING, the last event kind the reference channel prints that this feed did not.
 *
 * Counted off twenty days of it: 3,997 rows, and every one is a liquidation, an imminent
 * liquidation, a cascade summary, a TWAP start, a large deposit - or one of twenty-eight staking
 * rows. Rare, about one and a half a day, and the only remaining gap in a feed that is otherwise
 * one-to-one. See tools/verify-flows-filters.mjs for the rest of the measured numbers.
 *
 * THREE LABELS, AND ONLY TWO OF THEM ARE EVENTS.
 *
 *   Large HYPE Staked              spot balance -> staking balance            delegated up
 *   Large HYPE Unstake Initiated   staking balance -> the seven-day queue     pending up
 *   Large HYPE Unstake Finalized   the queue maturing                         nothing signs it
 *
 * All three are read from BALANCES rather than from transactions, for a reason worth reading
 * before changing it - see "where the events come from" below.
 *
 * The third is not observed anywhere, because nothing signs it: a Hyperliquid unstaking withdrawal
 * matures on its own after seven days and no transaction marks the moment. The reference channel
 * does not read it either - IT SCHEDULES IT, and their own history proves it. Every finalization
 * in the twenty days whose initiation also falls inside the window pairs with it at seven days to
 * the second:
 *
 *   413.0K HYPE   initiated 08-05 00:06   finalized 08-12 00:06   7.00000 days
 *   106.5K HYPE   initiated 08-05 00:16   finalized 08-12 00:16   7.00000 days
 *   336.6K HYPE   initiated 08-07 11:47   finalized 08-14 11:47   7.00000 days
 *   113.0K HYPE   initiated 08-12 02:25   finalized 08-19 02:25   7.00000 days
 *   100.0K HYPE   initiated 08-14 14:56   finalized 08-21 14:56   6.99997 days
 *
 * The other seven finalizations were initiated before the window opened. So this does the same
 * thing: a withdrawal is remembered when it is initiated and printed again when it matures. Safe
 * to schedule because the queue cannot be cancelled - once cWithdraw is signed the HYPE is in it -
 * so there is no state in which the promised row turns out to be wrong.
 *
 * WHICH MEANS IT HAS TO SURVIVE A RESTART, and that is the whole reason this file touches disk. A
 * seven-day timer in memory, on a box that deploys several times a day, is a timer that never
 * fires. The pending queue is a small JSON file, rewritten when it changes and read at boot.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { recorderLockStatus } from './recorderLock.js';
import { hlCtxFor } from './hlCtx.js';

export interface StakeEvent {
  ts: number;
  coin: 'HYPE';
  side: 'long' | 'short';
  size: number;
  usd: number;
  address: string;
  price: number;
  method: string;
  kind: 'stake';
  /** which of the three labels this row is */
  stake: 'staked' | 'unstake' | 'unstaked';
  hash?: string;
}

/* ONE HUNDRED THOUSAND HYPE, and the number is theirs rather than a round one that resembles it.
 * All twenty-eight rows are at or above it and the smallest three are exactly 100.0K - a floor in
 * COIN rather than in dollars, which is what the dollar column proves: their smallest row is
 * $5.55M and a $6.15M row also appears, so no dollar threshold sits between them. Held against the
 * fixture by verify:flowsfilters. */
const STAKE_HYPE = Number(process.env.HL_STAKE_HYPE ?? 100_000);

/* SEVEN DAYS, AND THE VENUE SAYS SO, not just the channel that republishes it. `delegatorHistory`
   records a withdrawal twice - `phase: "initiated"` and later `phase: "finalized"` - so the queue
   can be measured directly: 190 staking wallets off the map's own leaderboard, 208 pairs matched
   by wallet and amount, and every one of them 7.00000 days apart, worst 1.1 seconds off. The
   channel's five pairs said the same thing; this says it from the ledger.

   That second record is also the alternative to scheduling, and it is deliberately not used: it is
   readable only per address, which means polling wallets to learn something already known the
   moment the withdrawal was signed. Scheduling is exact because the queue cannot be cancelled. */
const UNSTAKE_MS = Number(process.env.HL_UNSTAKE_MS ?? 7 * 86_400_000);

/* EIGHT DECIMALS, and read off the venue rather than assumed - twelve minutes of the stream
   carried no staking action at all, which is what a chain-wide rate of a few dozen a day looks
   like through a twelve-minute window, and is also indistinguishable from a watcher wired to a
   field that does not exist. So the shape was confirmed against transactions that have already
   happened: delegatorHistory names a wallet's staking records with their hashes, and the
   explorer's txDetails gives back what it calls each one.
     0xfb599be4  cDeposit   wei 301906317082629  = 3,019,063.1708262898 HYPE
     0x6ada5cd6  cWithdraw  wei  16957843406916  =   169,578.43406916  HYPE
   Both agree with the amounts delegatorHistory reports for the same hashes, and `user`, `time` and
   `hash` sit at the top level of the transaction exactly as the deposit path reads them.

   AND THE STREAM IS QUIET BECAUSE STAKING IS RARE, which is worth writing down because the two
   look identical: thirty minutes and twenty-five thousand transactions carried no staking action
   of any size. Measured against the ledger rather than guessed at - 190 staking wallets on the
   leaderboard produced ten records in twenty-four hours between them, none in the last hour - so a
   quiet half hour is the expected reading and a large one, at this floor, is about one and a half
   a day. `stake.actions` in /api/live/status is what tells the two apart over a week.

   NOT tokenDelegate, which is the other staking action and would double every row: the same wallet
   signs cDeposit to move HYPE into its staking balance and then tokenDelegate to choose a
   validator for it, same amount, minutes apart. The first is the event; the second is bookkeeping
   about where it sits. The reference channel prints one row and so does this. */
const HYPE_WEI = 1e8;

/* The queue's path, and the reason it is a knob is that the thing worth testing about this file
   is the seven-day round trip - initiate, write, restart, mature - and a gate must not schedule
   phantom rows into the queue the live feed reads. Overriding it also lifts the recorder-lock
   guard below, because that guard exists to stop two servers writing ONE box's queue and a gate
   pointed at its own scratch file is not that. */
const PENDING_PATH = process.env.HL_UNSTAKE_PATH ?? 'data/hl/pending-unstakes.json';
const OWN_PATH = !!process.env.HL_UNSTAKE_PATH;

/* A matured withdrawal is still printed if the sweep was asleep when it matured - a deploy, or the
   box being down - but not one so old the feed has already scrolled past where it belongs. A day
   is the same grace the ring itself keeps. */
const LATE_MS = Number(process.env.HL_UNSTAKE_LATE_MS ?? 86_400_000);

interface Pending {
  /** when it matures */
  at: number;
  address: string;
  size: number;
  hash?: string;
}

let pending: Pending[] = [];
let sink: ((e: StakeEvent) => void) | null = null;

const status = {
  /* Reads against baselines is the shape of a working pass: a wallet costs one baseline once and
     then answers forever. `errors` climbing is the budget or the endpoint. `watching` at zero for
     more than a lap means the walk found nobody, which on this leaderboard would be wrong - a
     third of it holds more than the floor. */
  reads: 0, baselines: 0, errors: 0, lastErrStatus: 0, resumed: 0, throttles: 0,
  staked: 0, unstakeInitiated: 0, unstakeFinalized: 0,
  noPrice: 0, dropped: 0, loaded: 0,
};
export const hlStakeStatus = () => ({
  ...status,
  watching: watch.length,
  known: held.size,
  /* How far through the slow walk this is, so "no rows yet" can be told from "not started yet". */
  walkedPct: walkTotal ? Math.round((100 * discoverCursor) / walkTotal) : 0,
  /* Where the governor has settled. Pinned at the floor means the venue is refusing steadily and
     something else on this IP is spending the budget. */
  asksMin: Math.round(asksMin),
  pending: pending.length,
  floorHype: STAKE_HYPE,
});

/* THE WALK TRAVELS WITH THE QUEUE, and without it a deploy is not a pause - it is a rewind.
 *
 * The slow walk takes about forty minutes to read six thousand accounts at this rate, and this box
 * is deployed to every few minutes by several sessions at once. Started from zero each time, it
 * never reached the end, so `watch` stayed empty and the fast rotation - the part that actually
 * publishes rows - never began. Observed as `watching: 0` with `known` climbing to two hundred and
 * then resetting.
 *
 * The exact same mistake the map's sweep made, in a different file, three hours earlier. Anything
 * on this box that walks a long list has to write down where it got to.
 *
 * The BASELINES travel too, and that is the more interesting half: a wallet whose balance moved
 * while the box was being deployed is compared against what it held before the deploy, so the
 * event is published late rather than lost. Its row is stamped now, because when it happened
 * inside the gap is not knowable. */
function savePending(): void {
  if (!OWN_PATH && !recorderLockStatus().held) return;
  try {
    if (!existsSync(dirname(PENDING_PATH))) mkdirSync(dirname(PENDING_PATH), { recursive: true });
    writeFileSync(PENDING_PATH + '.tmp', JSON.stringify({
      pending,
      /* Flat pairs rather than an object of objects: 1,800 wallets, and this is rewritten whenever
         the walk advances. */
      held: [...held].map(([a, h]) => [a, h.delegated, h.queued]),
      discoverAt,
      discoverCursor,
    }));
    renameSync(PENDING_PATH + '.tmp', PENDING_PATH);
  } catch {
    /* a full disk must not take the feed down; the worst case is a missed row in a week */
  }
}

/* The walk moves a slice at a time and the file is 1,800 entries; writing it after every slice
   would be a hundred writes a minute for a queue that changes twice a day. Coalesced. */
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function saveSoon(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; savePending(); }, 5_000);
  saveTimer.unref?.();
}

function loadPending(): void {
  try {
    if (!existsSync(PENDING_PATH)) return;
    const raw = JSON.parse(readFileSync(PENDING_PATH, 'utf8')) as
      { pending?: Pending[]; held?: Array<[string, number, number]>; discoverAt?: number; discoverCursor?: number }
      | Pending[];
    /* The first version of this file was a bare array of pending withdrawals. Reading it is one
       line and means a deploy does not drop a week's queue on the floor. */
    const obj = Array.isArray(raw) ? { pending: raw } : raw;
    const now = Date.now();
    pending = (obj.pending ?? []).filter((q) => !!q
      && Number.isFinite(q.at)
      && Number.isFinite(q.size)
      /* Anything that matured longer ago than the grace window is dropped rather than printed
         late: the row would land in the middle of the scrollback, at a time nobody was looking. */
      && q.at > now - LATE_MS
      && typeof q.address === 'string');
    status.loaded = pending.length;

    for (const row of obj.held ?? []) {
      if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
      if (!Number.isFinite(row[1]) || !Number.isFinite(row[2])) continue;
      held.set(row[0], { delegated: row[1], queued: row[2] });
    }
    rebuildWatch();
    if (Number.isFinite(obj.discoverAt)) discoverAt = Number(obj.discoverAt);
    if (Number.isFinite(obj.discoverCursor)) discoverCursor = Math.max(0, Number(obj.discoverCursor));
    status.resumed = held.size;
  } catch {
    /* A corrupt file is treated as absent. It costs at most a week of pending rows and one walk;
       refusing to start would cost the live ones too. */
    pending = [];
  }
}

/* The mark is read rather than carried, because the action does not carry one: HYPE moving
   between two of its own balances has no price attached to it. hlCtx holds the whole market map
   on a forty-five second cache, so this is a lookup and not a request - and awaited rather than
   assumed present, for the one case that matters, which is the first staking action after a boot.
   The row's timestamp is the action's own, so nothing about the ordering depends on how long this
   takes. */
async function emit(e: Omit<StakeEvent, 'usd' | 'price'>): Promise<void> {
  /* NO MARK, NO ROW - the size in HYPE is the fact of the matter, but a feed whose every other row
     is a dollar figure cannot print one without one: it would sort and filter as zero.
     
     WHICH MEANS IT WAITS RATHER THAN GIVING UP. The venue answers /info with a 429 often enough to
     see it in a minute of testing, and hlCtx hands back null when its own refresh was refused. One
     of those, against an event that happens about one and a half times a day, would drop a row
     nothing will ever replay. Three tries over half a minute costs nothing here - this is already
     off the critical path, and the row carries its own timestamp. */
  for (let i = 0; i < 3; i++) {
    /* A fixed mark, for a gate. What this file is worth checking on is which balance movements
       become rows and which do not, and none of that is about the price - so the price is the one
       thing a gate should not have to ask the venue for, over an endpoint that answers 429 often
       enough to make the run a coin toss. Unset in production, where the mark is the point. */
    const px = Number(process.env.HL_STAKE_PRICE) || Number((await hlCtxFor('HYPE'))?.mark);
    if (Number.isFinite(px) && px > 0) {
      sink?.({ ...e, usd: e.size * px, price: px });
      return;
    }
    if (i < 2) await new Promise((r) => setTimeout(r, PRICE_RETRY_MS));
  }
  status.noPrice++;
}

/* ---- WHERE THE EVENTS COME FROM, AND WHY IT IS NOT THE STREAM ----
 *
 * The first version of this read `cDeposit` and `cWithdraw` off `explorerTxs`, which is where the
 * deposit watcher reads its own transfers, and it never fired. THE STREAM IS A SAMPLE. Captured
 * forty-five seconds of it with each transaction's own block height, then asked the explorer for
 * those same blocks: eight of them, and it had delivered exactly ONE transaction from each against
 * real counts of 1,271 to 3,486. About one twentieth of one per cent. A staking action at that
 * rate would be seen roughly never, and a watcher that never fires is worse than no watcher,
 * because the filter offers a kind that produces nothing.
 *
 * So the BALANCES are read instead. `delegatorSummary` is one light /info call per address and
 * carries the three numbers this needs, and a CHANGE in them is exactly the event:
 *
 *   delegated + undelegated up      HYPE moved into the staking balance     Staked
 *   totalPendingWithdrawal up       it joined the seven-day queue           Unstake Initiated
 *
 * WHO IS WORTH ASKING. The map already keeps the leaderboard's top accounts and already pays for
 * that list. Of four hundred of them, 170 stake at all and 124 hold at least 100K HYPE - and a
 * wallet holding less than the floor cannot produce a row above it. So the pass is two-tier, the
 * same shape as the map's own hot-account pass: one slow walk of everybody to learn who qualifies,
 * then a fast rotation over only those. About 1,860 of the map's six thousand, which at the rate
 * below is a lap every twelve minutes.
 *
 * TWELVE MINUTES LATE IS THE PRICE, and it is the right trade for an event that happens about one
 * and a half times a day. Nothing cheaper exists: there is no venue-wide staking feed, and the
 * per-address ledger is the only complete source.
 *
 * A WALLET'S FIRST READING PUBLISHES NOTHING - it establishes what that wallet already held.
 * Without it, every restart would republish every staked balance on the leaderboard as though it
 * had just happened.
 */

/* THE RATE IS NOT A NUMBER, IT IS A NEGOTIATION.
 *
 * A hundred and fifty a minute was the first guess and the venue refused about one call in twenty
 * - harmless in itself, the bucket absorbs it, but the right rate is whatever is left after the
 * map's sweep has taken what it needs, and that moves: the sweep speeds up when accounts go
 * at-risk, and this box shares an IP with everything else on it.
 *
 * So it finds the number. Additive increase, multiplicative decrease - the same rule TCP uses for
 * the same problem: creep up while the venue is answering, halve on a refusal. It settles just
 * under whatever is actually available and stays there, and it gets out of the map's way by itself
 * when the map wants more. The floor is not zero, because a pass that has given up entirely never
 * discovers that the pressure has passed. */
const ASKS_MAX = Number(process.env.HL_STAKE_ASKS_MIN ?? 150);
const ASKS_FLOOR = Number(process.env.HL_STAKE_ASKS_FLOOR ?? 20);
/* Per minute, added to the sustained rate for every clean minute. Gentle, because the cost of
   being one notch too fast is a refused call and the cost of being a notch too slow is nothing. */
const ASKS_CREEP = Number(process.env.HL_STAKE_ASKS_CREEP ?? 10);
let asksMin = Math.min(ASKS_MAX, 60);
/* How often the slow walk starts again, and how much of it each tick does. A day, because the
   leaderboard itself moves slowly and a wallet that starts staking today is worth finding
   tomorrow rather than this minute. */
const DISCOVER_MS = Number(process.env.HL_STAKE_DISCOVER_MS ?? 86_400_000);
const DISCOVER_SLICE = Number(process.env.HL_STAKE_DISCOVER_SLICE ?? 12);
const ROTATE_SLICE = Number(process.env.HL_STAKE_ROTATE_SLICE ?? 12);
const TICK_MS = Number(process.env.HL_STAKE_TICK_MS ?? 5_000);
const INFO_URL = 'https://api.hyperliquid.xyz/info';
/* Between tries at pricing a row - see emit. Long enough to outlast a refused refresh. */
const PRICE_RETRY_MS = Number(process.env.HL_STAKE_PRICE_RETRY_MS ?? 12_000);

interface Held { delegated: number; queued: number }
/* What each watched wallet held when it was last read. */
const held = new Map<string, Held>();
/* THE LIST IS CAPPED, AND THE CAP IS THE BOX RATHER THAN THE MARKET.
 *
 * About 1,860 of the map's six thousand hold more than the floor, and a lap of those is the number
 * that decides how late a row is. Measured on this box: the governor settles at its FLOOR of
 * twenty asks a minute, because the /info budget is already spent by the map's sweep - the thing
 * this feed's levels actually rest on - and every extra call is refused. Twenty a minute over
 * eighteen hundred wallets is an hour and a half a lap, which is not a live feed.
 *
 * So it watches the biggest holders instead. A row needs 100K HYPE to MOVE, and the wallets that
 * move that much are a handful of funds: the reference channel's twenty-eight rows in twenty days
 * came from about fifteen distinct addresses. Three hundred of the largest is a lap every fifteen
 * minutes at the floor rate, and it is where nearly all of the rows will come from.
 *
 * If this box ever gets its own /info budget - a second IP, or a node - this cap and the sweep's
 * six thousand are the two lines to spend it on. */
const WATCH_MAX = Number(process.env.HL_STAKE_WATCH_MAX ?? 300);
/* Wallets worth re-reading: the largest holders the discovery walk has found. */
let watch: string[] = [];
let discoverAt = 0;
let discoverCursor = 0;
let rotateCursor = 0;
let walkTotal = 0;
let tokens = asksMin;

/* Refilled every second rather than every minute, so a lap is paced rather than fired in bursts
   the venue answers with a 429. */
setInterval(() => { tokens = Math.min(asksMin, tokens + asksMin / 60); }, 1000).unref?.();
/* And the rate itself creeps up once a minute, as long as the last minute was clean. */
setInterval(() => {
  if (refusedThisMinute) { refusedThisMinute = false; return; }
  asksMin = Math.min(ASKS_MAX, asksMin + ASKS_CREEP);
}, 60_000).unref?.();
let refusedThisMinute = false;

async function summary(address: string): Promise<Held | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const r = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'delegatorSummary', user: address }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      status.lastErrStatus = r.status;
      /* A 429 is not an error, it is the governor working - counted as a throttle below. Counting
         it twice made a healthy pass look broken: `errors` climbing forever while everything it
         publishes is correct. */
      if (r.status !== 429) status.errors++;
      /* A 429 IS THE BUDGET SPEAKING. Spend the bucket, halve the sustained rate, and let the
         creep above find the ceiling again from underneath. */
      if (r.status === 429) {
        tokens = 0;
        refusedThisMinute = true;
        asksMin = Math.max(ASKS_FLOOR, Math.floor(asksMin / 2));
        status.throttles++;
      }
      return null;
    }
    const j = await r.json() as Record<string, unknown>;
    const delegated = Number(j?.delegated ?? 0) + Number(j?.undelegated ?? 0);
    const queued = Number(j?.totalPendingWithdrawal ?? 0);
    if (!Number.isFinite(delegated) || !Number.isFinite(queued)) return null;
    return { delegated, queued };
  } catch {
    status.errors++;
    /* Zero for "never reached the endpoint" - a timeout or a dropped socket - as against a status
       the venue actually returned. The two want different answers and looked identical. */
    status.lastErrStatus = 0;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Compare a wallet's reading against its last one and publish what moved. */
export function reconcile(address: string, now: Held): void {
  const was = held.get(address);
  held.set(address, now);
  status.reads++;
  /* FIRST SIGHTING: a baseline, never a row. */
  if (!was) { status.baselines++; return; }

  const ts = Date.now();
  const staked = now.delegated - was.delegated;
  if (staked >= STAKE_HYPE) {
    status.staked++;
    /* Staking is HYPE leaving the market and unstaking is it coming back, which is the reading a
       trader takes off the row - so the direction follows that rather than the sign of a balance. */
    void emit({ ts, coin: 'HYPE', side: 'short', size: staked, address, method: 'delegatorSummary', kind: 'stake', stake: 'staked' });
  }

  const queued = now.queued - was.queued;
  if (queued >= STAKE_HYPE) {
    status.unstakeInitiated++;
    void emit({ ts, coin: 'HYPE', side: 'long', size: queued, address, method: 'delegatorSummary', kind: 'stake', stake: 'unstake' });
    /* THE MATURITY, SCHEDULED. The queue is exactly seven days - measured 208 times off the
       venue's own ledger, see UNSTAKE_MS - and no transaction marks it, so it is remembered here
       and printed then. Stamped from now rather than from the true initiation, which happened
       somewhere inside this pass's lap: at most twelve minutes early against a seven-day wait. */
    pending.push({ at: ts + UNSTAKE_MS, address, size: queued });
    /* Bounded, because a queue that only grows is a file that only grows. Seven days at the
       observed rate is a handful of entries and a thousand is far past anything real - and past it
       the OLDEST go, which are the ones closest to being printed, so the bound can cost a row but
       can never reorder the ones it keeps. */
    if (pending.length > 1000) pending.splice(0, pending.length - 1000);
    savePending();
  }
}

/** One tick of the pass, bounded by the token bucket. */
/* Rebuild `watch` from what the walk has found so far. Largest first, because the cap has to cut
   somewhere and the biggest holders are where the rows come from. */
function rebuildWatch(): void {
  watch = [...held.entries()]
    .sort((a, b) => (b[1].delegated + b[1].queued) - (a[1].delegated + a[1].queued))
    .slice(0, WATCH_MAX)
    .map(([a]) => a);
}

/** A slice of the slow walk: find who holds more than the floor. */
async function walk(addresses: readonly string[]): Promise<void> {
  const now = Date.now();
  if (now - discoverAt <= DISCOVER_MS && discoverCursor === 0) return;
  for (let i = 0; i < DISCOVER_SLICE && discoverCursor < addresses.length; i++) {
    if (tokens < 1) return;
    tokens--;
    const addr = addresses[discoverCursor++] as string;
    const s = await summary(addr);
    if (!s) continue;
    if (s.delegated + s.queued >= STAKE_HYPE) {
      if (!held.has(addr)) status.baselines++;
      held.set(addr, s);
    } else {
      held.delete(addr);
    }
  }
  rebuildWatch();
  saveSoon();
  if (discoverCursor >= addresses.length) {
    discoverAt = Date.now();
    discoverCursor = 0;
    savePending();
  }
}

/** A slice of the fast rotation: re-read the biggest holders and publish what moved. */
async function rotate(): Promise<void> {
  if (!watch.length) return;
  for (let i = 0; i < ROTATE_SLICE; i++) {
    if (tokens < 1) return;
    tokens--;
    const addr = watch[rotateCursor % watch.length] as string;
    rotateCursor++;
    const s = await summary(addr);
    if (s) reconcile(addr, s);
  }
}

/* THE TWO SHARE THE BUDGET RATHER THAN QUEUE BEHIND EACH OTHER.
 *
 * The walk used to run to completion before the rotation started, which reads fine and is wrong on
 * this box: at the rate the governor settles to, a lap of six thousand accounts is about five
 * hours, so the part that actually publishes rows would have been silent for five hours after
 * every boot - and then again for five hours every day when the walk came round. The walk is
 * maintenance; the rotation is the feature. They take turns out of the same bucket, so the feature
 * starts working as soon as the walk has found anybody at all. */
async function tick(addresses: readonly string[]): Promise<void> {
  if (!addresses.length) return;
  walkTotal = addresses.length;
  await rotate();
  await walk(addresses);
}

/** Print the withdrawals that have matured. */
function sweep(): void {
  if (!pending.length) return;
  const now = Date.now();
  const due = pending.filter((p) => p.at <= now);
  if (!due.length) return;
  pending = pending.filter((p) => p.at > now);
  savePending();
  for (const p of due) {
    if (p.at < now - LATE_MS) { status.dropped++; continue; }
    status.unstakeFinalized++;
    void emit({
      ts: p.at,
      coin: 'HYPE',
      side: 'long',
      size: p.size,
      address: p.address,
      method: 'unstakeMatured',
      kind: 'stake',
      stake: 'unstaked',
      hash: p.hash,
    });
  }
}

export function startHlStake(
  onEvent: (e: StakeEvent) => void,
  addresses: () => readonly string[],
): void {
  sink = onEvent;
  loadPending();
  /* A minute is finer than the row needs - the reference channel's own finalizations land on the
     initiation's minute - and coarse enough that seven days of it costs nothing. */
  const t = setInterval(sweep, Number(process.env.HL_UNSTAKE_SWEEP_MS ?? 60_000));
  t.unref?.();
  sweep();

  /* One pass at a time. A tick can outlast its interval when the venue is slow, and two laps
     racing each other would read the same wallet twice and reconcile it against itself. */
  let running = false;
  const p = setInterval(() => {
    if (running) return;
    running = true;
    void tick(addresses()).finally(() => { running = false; });
  }, TICK_MS);
  p.unref?.();
}
