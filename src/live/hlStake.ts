/* HYPE STAKING, the last event kind the reference channel prints that this feed did not.
 *
 * Counted off twenty days of it: 3,997 rows, and every one is a liquidation, an imminent
 * liquidation, a cascade summary, a TWAP start, a large deposit - or one of twenty-eight staking
 * rows. Rare, about one and a half a day, and the only remaining gap in a feed that is otherwise
 * one-to-one. See tools/verify-flows-filters.mjs for the rest of the measured numbers.
 *
 * THREE LABELS, AND ONLY TWO OF THEM ARE EVENTS.
 *
 *   Large HYPE Staked              spot balance -> staking balance            cDeposit
 *   Large HYPE Unstake Initiated   staking balance -> the seven-day queue     cWithdraw
 *   Large HYPE Unstake Finalized   the queue maturing                         nothing signs it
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

/* THE STREAM DOUBLES. Every transaction arrives twice - hlChain found this the same way, and
   deduping on hash is what its deposit path does. Own set rather than a shared one, so this
   watcher can be removed without leaving a hole in that one. */
const seen = new Set<string>();
const SEEN_MAX = 2000;

const status = {
  actions: 0, staked: 0, unstakeInitiated: 0, unstakeFinalized: 0,
  belowFloor: 0, noPrice: 0, dropped: 0, loaded: 0, duplicates: 0,
};
export const hlStakeStatus = () => ({ ...status, pending: pending.length, floorHype: STAKE_HYPE });

/* Only the process holding the recorder lock writes the queue, for the reason every other file
   here gives: two servers on one box would each schedule the same withdrawal, and seven days later
   the feed would print it twice, indistinguishably. */
function savePending(): void {
  if (!OWN_PATH && !recorderLockStatus().held) return;
  try {
    if (!existsSync(dirname(PENDING_PATH))) mkdirSync(dirname(PENDING_PATH), { recursive: true });
    writeFileSync(PENDING_PATH + '.tmp', JSON.stringify(pending));
    renameSync(PENDING_PATH + '.tmp', PENDING_PATH);
  } catch {
    /* a full disk must not take the feed down; the worst case is a missed row in a week */
  }
}

function loadPending(): void {
  try {
    if (!existsSync(PENDING_PATH)) return;
    const raw: unknown = JSON.parse(readFileSync(PENDING_PATH, 'utf8'));
    if (!Array.isArray(raw)) return;
    const now = Date.now();
    pending = (raw as Pending[]).filter((q) => !!q
      && Number.isFinite(q.at)
      && Number.isFinite(q.size)
      /* Anything that matured longer ago than the grace window is dropped rather than printed
         late: the row would land in the middle of the scrollback, at a time nobody was looking. */
      && q.at > now - LATE_MS
      && typeof q.address === 'string');
    status.loaded = pending.length;
  } catch {
    /* A corrupt queue is treated as empty. It costs at most a week of pending rows; refusing to
       start would cost the live ones too. */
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
  const px = Number((await hlCtxFor('HYPE'))?.mark);
  /* No mark, no row. The size in HYPE is the fact of the matter, but a feed whose every other row
     is a dollar figure cannot print one without one - it would sort and filter as zero. */
  if (!Number.isFinite(px) || px <= 0) { status.noPrice++; return; }
  sink?.({ ...e, usd: e.size * px, price: px });
}

/** One transaction from the explorer stream. True if it was a staking action, handled or not. */
export function noteStakeTx(tx: Record<string, unknown>): boolean {
  const a = (tx?.action ?? null) as Record<string, unknown> | null;
  const type = String(a?.type ?? '');
  if (type !== 'cDeposit' && type !== 'cWithdraw') return false;
  status.actions++;

  const dedupe = typeof tx?.hash === 'string' ? tx.hash : '';
  if (dedupe) {
    if (seen.has(dedupe)) { status.duplicates++; return true; }
    seen.add(dedupe);
    if (seen.size > SEEN_MAX) for (const h of seen) { seen.delete(h); if (seen.size <= SEEN_MAX * 0.75) break; }
  }

  const size = Number(a?.wei) / HYPE_WEI;
  if (!Number.isFinite(size) || size < STAKE_HYPE) { status.belowFloor++; return true; }

  const address = String(tx?.user ?? a?.user ?? '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) return true;
  const ts = Number(tx?.time) || Date.now();
  const hash = typeof tx?.hash === 'string' ? tx.hash : undefined;

  if (type === 'cDeposit') {
    status.staked++;
    /* Staking is money leaving the market and unstaking is money coming back to it, which is the
       reading a trader takes off the row - so the direction follows that rather than the sign of
       some balance. */
    void emit({ ts, coin: 'HYPE', side: 'short', size, address, method: 'cDeposit', kind: 'stake', stake: 'staked', hash });
    return true;
  }

  status.unstakeInitiated++;
  void emit({ ts, coin: 'HYPE', side: 'long', size, address, method: 'cWithdraw', kind: 'stake', stake: 'unstake', hash });
  pending.push({ at: ts + UNSTAKE_MS, address, size, hash });
  /* Bounded, because a queue that only grows is a file that only grows. Seven days at the observed
     rate is a handful of entries and a thousand is far past anything real - and past it the OLDEST
     go, which are the ones closest to being printed, so the bound can cost a row but can never
     reorder the ones it keeps. */
  if (pending.length > 1000) pending.splice(0, pending.length - 1000);
  savePending();
  return true;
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

export function startHlStake(onEvent: (e: StakeEvent) => void): void {
  sink = onEvent;
  loadPending();
  /* A minute is finer than the row needs - the reference channel's own finalizations land on the
     initiation's minute - and coarse enough that seven days of it costs nothing. */
  const t = setInterval(sweep, Number(process.env.HL_UNSTAKE_SWEEP_MS ?? 60_000));
  t.unref?.();
  sweep();
}
