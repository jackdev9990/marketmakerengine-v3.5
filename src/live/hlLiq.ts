/* Hyperliquid liquidations, with the wallet that took them.
 *
 * I told Gustav once that Hyperliquid publishes no liquidation feed. That was wrong, and the way it
 * is wrong is worth writing down so nobody re-derives it.
 *
 * There is no global liquidation subscription. What there IS:
 *
 *   - Every fill in `userFills` carries a `liquidation` object when it was forced:
 *     { liquidatedUser, markPx, method }. `method` is almost always "market" - the position is
 *     closed against the open book - and only rarely "backstop".
 *   - The PUBLIC `trades` stream carries `users: [addr, addr]` - both counterparties of every
 *     single trade.
 *
 * And three things that look like answers and are not:
 *
 *   - The HLP vault address has no fills at all. The liquidator address has fills, but only two
 *     liquidations in two thousand over three months, because backstop is the rare path. Neither
 *     is a global feed.
 *   - `userFills` over the WebSocket is capped at FIFTEEN users per connection ("Cannot track
 *     more than 15 total users"), so watching a fixed universe of addresses is not on.
 *   - the venue's GLOBAL transaction stream (wss://rpc.hyperliquid.xyz/ws, `explorerTxs`) carries
 *     only signed user actions. Sampled for a minute: 872 rows, all of them order / cancel /
 *     cancelByCloid / evmRawTx / batchModify / noop, and not one liquidation among them. A forced
 *     close is the clearinghouse acting, not an account signing, so it is not on the chain's action
 *     feed at all - which is worth knowing, because that stream IS how TWAP placements and large
 *     deposits are found (see hlChain.ts) and it looks like it should answer this too.
 *   - the makers who ABSORB a liquidation do not see it. Eight of the busiest wallets on the tape,
 *     three hours of their fills each, and not one `liquidation` object between them: the field is
 *     on the victim's own fill and nowhere else. So there is no small set of accounts to watch
 *     that would see everything.
 *
 * So the shape is: watch the public tape, take the aggressor out of every trade, and ask that
 * wallet whether its fill was forced.
 *
 * WHICH LEAVES ONE QUESTION - how many wallets a minute can be asked - AND THAT IS THE WHOLE
 * STORY OF THIS FEED. Over REST it was thirty, because `userFillsByTime` is one of Hyperliquid's
 * heavy calls and the liquidation map on this same IP needs the rest of the budget. Measured
 * across the top forty coins, the tape names 251 DISTINCT AGGRESSORS A MINUTE. Thirty of two
 * hundred and fifty is why, on 2026-08-23, the reference channel published twenty-one
 * liquidations over fifty thousand dollars and this feed published three of them.
 *
 * The fifteen-user cap turned out to be per CONNECTION rather than per IP, which makes the
 * subscription a lookup channel: subscribe, take the snapshot of that wallet's last thirty fills,
 * unsubscribe, next. One socket does 254 a minute and spends nothing from the weight budget. See
 * src/live/hlFillsWs.ts - REST is still here for the exact fills of an event the snapshot may
 * only hold the tail of.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { recorderLockStatus } from './recorderLock.js';
import { dirname } from 'node:path';
/* WHO THE MAP SAYS IS ABOUT TO BE LIQUIDATED. The sweep next door already reads three thousand
   accounts' positions and every one carries the price the venue will close it at, so this costs
   no request - it is a list this process has already paid for and was throwing away. */
import { liqmapAtRisk, imminentLiquidations, liqmapTracked } from '../liqmap/worker.js';
/* THE CHEAP DOOR. A `userFills` subscription is public, opens with the wallet's last thirty fills,
   and costs nothing from the /info weight budget this box is already spending on the map sweep.
   See hlFillsWs.ts for what was measured before it was built. */
import { startHlFillsWs, hlAskFills, hlWatchFills, hlFillsWsReady, hlFillsWsStatus } from './hlFillsWs.js';
/* THE OTHER HALF OF THIS FEED. A quarter of the public tape carries a zero hash, which is a TWAP
   slice - see hlTwap.ts. The tape loop below hands those over; what comes back is an announced
   order, which travels the same pipe as everything else here. */
import { startHlTwap, noteTwapSlice, noteTwapOrder, hlTwapStatus, type TwapStart } from './hlTwap.js';
/* THE ONE EVENT IN THE REFERENCE CHANNEL THAT IS NOT ABOUT A POSITION: a desk arriving with
   money. It comes off Hyperliquid's global transaction stream, which costs nothing from the /info
   budget this box spends on the map sweep. See hlChain.ts. */
import { startHlDeposits, hlDepositsStatus } from './hlDeposits.js';
import { startHlChain, hlChainStatus, type ChainDeposit } from './hlChain.js';
import { startHlStake, hlStakeStatus, type StakeEvent } from './hlStake.js';
/* THE COUNTER ON THE FIREHOSE. Every public trade this file already receives is also five minutes
   of volume for its coin; hlSurge.ts turns those buckets into the reference channel's own
   "5m Volume Surge", and costs one addition per trade to do it. */
import { startHlSurge, noteTrade as noteSurgeTrade, hlSurgeStatus, type SurgeEvent } from './hlSurge.js';



const WS_URL = 'wss://api.hyperliquid.xyz/ws';
/* Every /info call in this module is tagged `x-lc-hl: background` in its headers: it is always-on
   work nobody is waiting on, and the process's weight accountant (live/hlBudget.ts) must let a
   browser's own request past it. The venue meters by weight per IP, and the IP is shared with
   whoever is sitting at the machine. */
const INFO_URL = 'https://api.hyperliquid.xyz/info';

/* An ORDER has to be worth a lookup - an order, not a fill, and the distinction is the whole
   detector.
 *
 * This threshold was applied to each trade message on its own, and measured against the live tape
 * that is close to useless: over sixty seconds across ten coins, 1,970 fills belonged to only 790
 * distinct orders, and the orders that matter are shredded. A $360.8K ETH order arrived as 33
 * fills averaging $10.9K - every one of them under this line. A $168.9K BTC order arrived as 309
 * fills averaging $550. Neither would ever have tripped a per-fill test, which is why the feed
 * could run for an hour finding nothing while the reference channel published twenty.
 *
 * Worse, the same test was spending the budget on the wrong things: 80 fills cleared $15K but they
 * belonged to only 54 orders, so a third of the probes were re-asking about an order already seen.
 *
 * Hyperliquid gives every fill of one aggressing order the same `hash`, so the order is recoverable
 * from the public tape exactly. The threshold now applies to the SUM, which is the number a human
 * would call the size of the trade. */
/* FIFTEEN THOUSAND WAS A BUDGET, NOT A JUDGEMENT, and the budget moved.
 *
 * It was set where it was because thirty REST lookups a minute could not pay for more, and it cost
 * real events: the wallet taken apart across nineteen coins on 2026-08-23 printed a $9 ZEC order
 * and a $41 kPEPE order among them, and a threshold in the thousands cannot see a cascade like
 * that at all. With the socket channel answering 240 a minute for free, the line only has to be
 * high enough to keep the dust out - a wallet trading two thousand dollars is not on its way to a
 * fifty-thousand-dollar liquidation this second, and the tape at that floor names 91 wallets a
 * minute, comfortably inside what the channel can ask. */
const PROBE_USD = Number(process.env.HL_LIQ_PROBE_USD ?? 2_000);

/* Fills of one order can straggle - the 309-fill example above took several seconds to work
   through the book - so an order stays open this long before it is forgotten. Short enough that a
   busy tape cannot grow the map without bound: at forty coins this holds a few thousand entries. */
const ORDER_TTL_MS = 15_000;
/* A voluntary close has to be BIG to be interesting - a liquidation at fifty thousand is news
   because it was forced, while a fifty-thousand-dollar exit is a Tuesday. The reference publishes
   these in the millions, so that is where this sits. */
const CLOSE_USD = Number(process.env.HL_CLOSE_USD ?? 1_000_000);
/* AND THE RULE IS THE PROFIT, NOT THE SIZE. Measured across every close the reference channel
   published in three forwarded windows - some forty rows - not one is under five hundred thousand
   dollars of realised profit and not one is a LOSS: +$501.60K, +$505.13K, +$508.98K, +$525.90K,
   +$544.77K ... +$4.50M. Their sentence is "trader closed X, realizing +Y profit", and the +Y is
   what earns the row.
   We published on notional alone, which is why one afternoon carried 202 close rows against their
   7 - and 115 of ours were losses, which their feed never prints. */
const CLOSE_PNL = Number(process.env.HL_CLOSE_PNL ?? 500_000);

/* SIZE IS NOT THE ONLY TELL, AND ON ITS OWN IT MISSES THE BIG ONES.
 *
 * A forced close is worked through the book in pieces, and the pieces can all be small: the HYPE
 * liquidation measured at $182,475 arrived as 136 fills whose LARGEST was nine thousand dollars.
 * Nothing in it would ever have tripped a fifteen-thousand-dollar probe threshold, so the whole
 * event was invisible - a detector that only looks at large trades is blind to precisely the
 * cascades worth reporting.
 *
 * The other tell is FREQUENCY. Measured over ninety seconds across twenty coins: 3,687 trades,
 * 811 distinct addresses, 93 of them printing something over $15K - but 47 addresses traded
 * twenty-plus times without ever printing one. A wallet hitting the tape twenty-five times in
 * half a minute is either a market maker, which the cache answers once and forgets, or someone
 * being taken apart. */
const BUSY_TRADES = Number(process.env.HL_BUSY_TRADES ?? 25);
const BUSY_WINDOW_MS = 30_000;
const busy = new Map<string, number>();
let busyResetAt = 0;

/* The order book's own grouping: hash -> what that order has traded so far, and who was in it.
   `probed` is what stops one order enqueueing its participants on every subsequent fill. */
interface OpenOrder { usd: number; at: number; users: Set<string>; probed: boolean }
const orders = new Map<string, OpenOrder>();
let ordersSweptAt = 0;

/* TELLING THE VICTIM FROM THE BOOK HE WAS FED TO.
 *
 * Grouping fills into orders fixed what the detector could SEE and immediately created a second
 * problem: a shredded order names everyone it traded against, and measured on the live tape 38
 * large orders named 444 participant slots - about a dozen wallets each. Asking about all of them
 * spends a budget of forty lookups a minute in seconds, and eleven of every twelve questions are
 * about a market maker who is never going to be the one liquidated.
 *
 * They are separable, and by exactly the thing that makes a liquidation a liquidation. A forced
 * close is ONE aggressing order worked through the book, so its victim appears in one hash however
 * many fills it takes. A maker is on the other side of order after order, so it appears in many.
 * Measured over the same minute: the median participant was in 5 distinct orders, the top tenth in
 * 37, and one wallet in 121.
 *
 * Twelve is deliberately far above where a victim could land - a cascade taking the same wallet
 * apart repeatedly still prints one order per liquidation, and twelve of those inside thirty
 * seconds is not something that happens - while still dropping about a third of the questions we
 * were never going to learn anything from.
 *
 * Counted by hash CHANGES rather than by holding a set per address: fills of one order arrive
 * together, so this is exact on the tape as published and costs one small record per wallet
 * instead of a set of hashes per wallet.
 */
/* TWELVE WAS BUILT ON A PREMISE THAT TURNED OUT TO BE FALSE.
 *
 * "A forced close is ONE aggressing order, so its victim appears in one hash however many fills it
 * takes." That is not how Hyperliquid liquidates. It takes a position in TRANCHES - separate orders
 * seconds apart, each with its own id - so a wallet being taken apart generates order after order,
 * which is the exact signature this filter uses to recognise a market maker.
 *
 * The census caught it. Over two hours and fifty minutes it found fifteen liquidations at or above
 * fifty thousand dollars and production had published five of them; the ten it missed were a single
 * BTC cascade between 01:56 and 02:02, five of them in the same second on wallets that had been
 * liquidated repeatedly. Everything else in that window - AAVE, XRP, four builder-dex markets - the
 * feed had.
 *
 * The measurement that set the original number says the median participant is in five distinct
 * orders and the top tenth in thirty-seven, so thirty-five still turns away the wallets genuinely
 * making a market all day, and nothing else. The two failure modes are not symmetric: dropping a
 * market maker costs one lookup out of a budget running at half, and dropping a cascade victim
 * costs the row this feed exists to print. */
const MAKER_ORDERS = Number(process.env.HL_MAKER_ORDERS ?? 35);

/* AND A BIG ORDER IS NEVER DISMISSED, whatever the wallet looks like. A market maker's own orders
   are small and numerous - that is what makes it one - so a substantial order is worth a question
   from anybody.
   TEN THOUSAND, NOT FIFTY. The exemption was first set at the feed's publish floor, which quietly
   assumed a $66K liquidation arrives as a $66K order. It does not: the venue takes a position in
   TRANCHES, so that event reaches the tape as four orders of sixteen thousand, every one of them
   under a fifty-thousand exemption - and a wallet being taken apart in four tranches is precisely
   the wallet the order-count heuristic then calls a market maker. Measured on a BTC cascade at
   04:51: this feed caught both events over $250K and one of six between $50K and $100K. */
const MAKER_EXEMPT_USD = Number(process.env.HL_MAKER_EXEMPT_USD ?? 10_000);

/* WHAT AN AT-RISK WALLET IS WORTH ASKING ABOUT.
 *
 * Selection was the reason this feed found nothing, and grouping fills into orders fixed the half
 * of it that was blind. The other half is that the budget is small - userFillsByTime is the heavy
 * endpoint and forty a minute already outweighs the whole liquidation-map sweep on the same IP -
 * so the question is not how to ask more, it is whom to ask about.
 *
 * An account the map has already measured as sitting within a few per cent of its liquidation
 * price is the best answer available, and it is free. Such a wallet gets asked about on a far
 * smaller order, is never dismissed as a market maker, and jumps the queue - because when the
 * ceiling binds, spending a lookup on somebody standing at the cliff edge beats spending it on
 * the largest trade of the minute.
 *
 * The bonus is additive on the queue's own ordering by size, so at-risk wallets sort ahead of
 * everyone and still sort sensibly among themselves.
 */
const RISK_USD = Number(process.env.HL_RISK_USD ?? 5_000);
const RISK_BONUS = 1e12;
const seenOrders = new Map<string, { last: string; n: number }>();
/* An address is asked about at most this often. A cascade hits the same wallet repeatedly and
   there is no sense asking twice for fills we already hold. */
const ADDR_TTL_MS = 20_000;
/* A hard ceiling on outbound lookups, so a violent minute cannot spend the whole rate budget.
 *
 * NINETY WAS OVER THE BUDGET BY ITSELF. Hyperliquid meters /info by weight against roughly 1200 a
 * minute per IP, and userFillsByTime is one of the heavy ones - ninety of them is more than the
 * whole allowance before the liquidation-map sweep asks for anything. The observable was a steady
 * quarter to a third of lookups coming back 429, which is worse than not asking: a refused lookup
 * costs the budget and returns nothing, so the ceiling was buying misses with the very requests
 * that were meant to prevent them.
 *
 * Forty leaves room for the sweep on the same IP. It is well above the ~18/min this actually needs
 * in a normal minute, and in a cascade - the only time the ceiling binds - the queue now spends it
 * biggest-print-first, so what gets dropped is the least likely to be a liquidation worth showing.
 */
/* THE CEILING FINDS ITS OWN LEVEL - AND A REFUSAL IS NOT THE SIGNAL TO LOWER IT.
 *
 * Everything about this number was inherited from a note saying userFillsByTime is one of the
 * heavy /info calls and that ninety a minute is over the allowance. That note set the ceiling at
 * forty, and the entire "we can only sample a fifth of the candidates" argument followed from it.
 * It had never been measured. Measured now, from one machine with nothing else running:
 *
 *     offered 120/min -> 76 succeeded,  26 refused
 *     offered 180/min -> 89 succeeded,  61 refused
 *     offered 300/min -> 119 succeeded, 127 refused
 *     offered 600/min -> 171 succeeded, 277 refused
 *
 * Successful throughput RISES monotonically with offered load. Hyperliquid's limiter hands out
 * tokens and rejects immediately when it has none - a 429 comes back in milliseconds with no body,
 * having cost the venue nothing and us nothing but the round trip. It is not a signal that we are
 * over a budget we are damaging; it is the limiter saying "not this one, try another".
 *
 * So the old loop had it exactly backwards: it cut the offered rate by forty per cent on a single
 * refusal, which is the one response guaranteed to reduce the number of liquidations found.
 *
 * What it watches instead is the REFUSAL RATE over a whole minute. Below half, there are tokens
 * going spare and asking more often converts directly into more found. Above eighty-five per cent
 * the queue is mostly talking to itself, and there is nothing to be gained by shouting louder -
 * that is also the shape a real block would take, which is the case worth backing away from.
 *
 * Two hundred a minute is where this sits by default rather than the six hundred that measured
 * fastest. Six hundred buys about seventy more lookups a minute at the price of sending three
 * rejected requests for every accepted one, at an endpoint we do not own and share with a
 * liquidation-map sweep. Two hundred is roughly a third refused and about a hundred successful -
 * two and a half times what this was doing - and leaves the venue's limiter room to serve
 * everything else on the box.
 */
const LOOKUP_MIN = Number(process.env.HL_LOOKUPS_MIN ?? 60);
const LOOKUP_MAX = Number(process.env.HL_LOOKUPS_MAX ?? 320);
const LOOKUP_STEP = 20;
/* The refusal rate over the last whole minute, which is the only thing worth steering on. */
const REFUSE_GROW_BELOW = 0.5;
const REFUSE_CUT_ABOVE = 0.85;
let lookupCeiling = Number(process.env.HL_MAX_LOOKUPS_PER_MIN ?? 200);
let refusedThisMinute = 0;
const EMIT_MS = 500;
const KEEP = 600;
const SEEN_MAX = 20_000;

export interface HlLiquidation {
  ts: number;
  coin: string;
  price: number;
  size: number;
  usd: number;
  /** the side that was liquidated: a long being force-closed prints as an aggressive sell */
  side: 'long' | 'short';
  /** the wallet that took it - the whole point of sourcing this from Hyperliquid */
  address: string;
  method: string;
  /* A forced exit and a chosen one are different events and the feed says which. The reference
     channel prints both - "Liquidated Long" and "trader closed $9.32M long, realizing +$2.03M" -
     and they come off the same fills, so reading only one of them left half the story inside a
     response we had already paid for. */
  /* 'imminent' is not something that happened - it is a position the map has measured sitting
     within a per cent of being closed out. The reference channel publishes it in the same stream
     and it is the more useful of the two, because a liquidation is news while a position about to
     be liquidated is a thing you can still act on. */
  /* 'deposit' is USDC arriving at an account, which is the reference channel's "Large Deposit".
     It is the only row here that is not about a position. */
  /* 'surge' is not about an account at all: five minutes of a coin's own volume against the day
     behind it, which is the reference channel's "5m Volume Surge". */
  kind?: 'liq' | 'close' | 'imminent' | 'twap' | 'deposit' | 'stake' | 'surge';
  /** surge only: the trailing five-minute average the bucket is measured against */
  avg?: number;
  /** surge only: buys minus sells across the bucket, in dollars - negative is net selling */
  delta?: number;
  /** imminent only: how far the mark still has to travel, as a fraction. */
  away?: number;
  /** twap only: how many minutes the order runs for. 150 is the reference's "2.5h". */
  minutes?: number;
  /** deposit only: the account the money came from, which is worth a click of its own */
  from?: string;
  /** deposit only: the transaction it was signed in */
  hash?: string;
  /** realised PnL, on a close */
  pnl?: number;
  /** decimals the venue quoted this instrument in; the averaged price is rounded back to it */
  dp?: number;
}

/* How many decimals the VENUE published for this price.
 *
 * A volume-weighted average invents precision: eleven fills at 0.191585 average to
 * 0.19158514... and printing that says the price was known to eight decimals when the venue
 * quoted six. The reference channel prints six because that is what Hyperliquid published, and the
 * tick differs per asset - ZEC quotes four decimals, PUMP eight - so this is read off the fill
 * rather than assumed. */
const decimalsOf = (px: string): number => {
  const dot = px.indexOf('.');
  return dot < 0 ? 0 : px.length - dot - 1;
};

/**
 * How many decimals to print an averaged price at.
 *
 * Neither half of this is enough alone, which is why it is fitted to the reference's own output
 * rather than assumed. Rounding to the FILLS' precision loses real information: FARTCOIN fills quote
 * five decimals, and eleven of them average to 0.19158514, which the reference published as
 * 0.191585 - six. But six significant figures alone is too few the other way: ZEC quotes four
 * decimals at 845.9809, and six figures would round that to 845.981, which the reference did not do.
 *
 * So it is the GREATER of the two - never coarser than the venue quoted, never fewer than six
 * significant figures for a number that is genuinely an average. That reproduces all twenty of the
 * reference rows, across four instruments quoting four, five and eight decimals.
 */
export function quoteDecimals(price: number, fillDp: number): number {
  if (!Number.isFinite(price) || price <= 0) return fillDp;
  /* Below one, the leading zeros after the point are not significant figures, so they are added on
     top of the six. At or above one, the integer digits use them up. */
  const sigDp = price < 1
    ? 6 + Math.max(0, -Math.floor(Math.log10(price)) - 1)
    : Math.max(0, 6 - (Math.floor(Math.log10(price)) + 1));
  return Math.min(12, Math.max(fillDp, sigDp));
}

type Listener = (batch: HlLiquidation[]) => void;

const listeners = new Set<Listener>();
const recent: HlLiquidation[] = [];
let pending: HlLiquidation[] = [];
let emitTimer: NodeJS.Timeout | null = null;

/** tid of every liquidation fill already emitted - the same fill reaches us from both sides. */
const seenFills = new Set<string>();
const askedAt = new Map<string, number>();
let lookupsThisMinute = 0;
let minuteStartedAt = 0;
let started = false;
let ws: WebSocket | null = null;
let retry = 0;
const status = {
  coins: 0, trades: 0, probes: 0, lookups: 0, found: 0, errors: 0, makers: 0, risky: 0,
  fallbackCoins: false, ceiling: 0, backoffs: 0, refuseRate: 0, connected: false,
  /* Why probes did not become lookups, and what the endpoint said when one failed. Without these a
     quiet feed and a throttled one are the same two numbers. */
  cappedMin: 0, cachedTtl: 0, alreadyQueued: 0, seeded: 0,
  lastErrStatus: 0,
  /* WHICH DOOR THE ANSWERS CAME THROUGH. `wsAnswers` against `restLookups` is the whole point of
     the socket channel: the first is free and the second is metered, and if the ratio ever falls
     back toward REST the feed is quietly back inside the old ceiling. `wsConfirms` counts the
     times a snapshot named a liquidation and was re-asked over REST for the exact fills. */
  wsAnswers: 0, wsConfirms: 0, restLookups: 0,
  /* THE LEDGER CHECK ON EVERY PUBLISHED EVENT. `confirmGrew` is the one that matters: it counts
     rows that would have gone out as a fraction of themselves. */
  confirmAsks: 0, confirmGrew: 0, confirmFails: 0, confirmSkipped: 0,
};

const filePath = (coin: string, date: string) => `data/rekt/hyperliquid/${coin}/${date}.ndjson`;

function record(liq: HlLiquidation): void {
  /* Same lock as the trade journal and the Bybit liquidation file: one process per machine may
     write the record, or a second server on another port appends every print twice and the copy
     is indistinguishable from a real one. */
  if (!recorderLockStatus().held) return;
  const date = new Date(liq.ts).toISOString().slice(0, 10);
  const path = filePath(liq.coin, date);
  try {
    if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, JSON.stringify(liq) + '\n');
  } catch {
    /* a full disk must not take the feed down */
  }
}

/**
 * Refill the live ring from what was recorded, so a restart does not blank the feed.
 *
 * The rows were already going to disk; only the ring anyone READS was memory-only, so every deploy
 * served an empty feed while the reference channel showed hours of scrollback. That is the most
 * visible way the two differ, and it is not a detection problem at all - the liquidations were
 * caught, recorded, and then not shown.
 *
 * Two days rather than one, because a deploy just after midnight UTC would otherwise seed almost
 * nothing. Sorted by time across coins and trimmed to the ring, which is what a feed reads.
 */
function seedFromDisk(): void {
  const root = 'data/rekt/hyperliquid';
  if (!existsSync(root)) return;
  const days = new Set([
    new Date().toISOString().slice(0, 10),
    new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
  ]);
  const rows: HlLiquidation[] = [];
  try {
    for (const coin of readdirSync(root)) {
      for (const day of days) {
        for (const r of hlLiqHistory(coin, day)) {
          if (Number.isFinite(r?.ts)) rows.push(r);
        }
      }
    }
  } catch {
    /* an unreadable recording is a thinner feed, not a dead one */
  }
  if (!rows.length) return;
  rows.sort((a, b) => a.ts - b.ts);
  /* THE COOLDOWN HAS TO SURVIVE A RESTART, and it did not.
   *
   * `announced` is in-memory, so every deploy re-published every warning that was still standing -
   * observed in production within minutes of shipping it: the same $23.1M BTC short announced at
   * 12:43 and again at 12:47, either side of a service restart. A warning repeated because we
   * restarted is a warning that means nothing, and deploys are the one moment it would happen to
   * every one of them at once.
   *
   * The recording is the memory. Every announcement was written to disk when it was made, so the
   * boot seed already has them - it only had to read them back. */
  for (const r of rows) {
    if (r.kind !== 'imminent' || !r.address || !r.coin) continue;
    const key = `${r.address}|${r.coin}`;
    const prev = announced.get(key);
    if (!prev || r.ts > prev.at) announced.set(key, { at: r.ts, away: Number(r.away) || 0 });
  }
  for (const r of rows.slice(-KEEP)) {
    normaliseLegacyPrice(r);
    recent.push(r);
  }
  status.seeded = recent.length;
  /* Nothing here can be shown twice, and it needs no guard of its own: a probe reaches three
     minutes back, but every fill it returns is dropped unless `ts >= startedAt`, and everything on
     disk is by definition older than this boot. A burst still in flight when the process stopped is
     lost rather than duplicated, which is the right way round. */
}

/* LEGACY ROWS, recorded before the price was rounded at the source, carry the raw average -
 * 0.19241258 where the venue quoted six decimals. They sit in the same column as corrected rows,
 * so the ragged precision is visible for as long as they are on screen.
 *
 * The test is deliberately narrow: only a value carrying MORE than seven significant digits is
 * touched, which is the signature of an average rather than a quote. ZEC's genuine 845.9809 has
 * seven and is left exactly as recorded. Display only - the recording on disk is not rewritten,
 * because it is what was actually observed.
 *
 * IT HAS TO RUN ON EVERY ROUTE OUT OF HERE, and that is what this being a function is for. It
 * lived inline in the boot seed, so one liquidation left by two doors wearing two different
 * prices: the live feed served it rounded, the scrollback served it raw. The feed identified a
 * print partly BY its price, so it could not tell the two were one event - and the reader saw
 * every row twice over, with the last digit different between the copies.
 */
function normaliseLegacyPrice(r: HlLiquidation): HlLiquidation {
  if (r.dp == null && Number.isFinite(r.price) && r.price > 0) {
    const sig = r.price.toPrecision(12).replace(/0+$/, '').replace(/[.-]/g, '').replace(/^0+/, '').length;
    if (sig > 7) r.price = Number(r.price.toPrecision(6));
  }
  return r;
}

/** Read a recorded day back. [] for a day nobody was listening on, which is honest. */
export function hlLiqHistory(coin: string, date: string): HlLiquidation[] {
  const path = filePath(coin, date);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean)
      .map((l) => normaliseLegacyPrice(JSON.parse(l) as HlLiquidation));
  } catch {
    return [];
  }
}

export const hlLiqStatus = () => ({
  ...status,
  /* How many candidates are waiting for their address cache window to pass - see enqueue. */
  deferred: deferred.size,
  /* WHICH BUILDER BOOKS THIS TAPE IS ACTUALLY ON. `coins: 117` cannot tell you whether the dex the
     reference channel just printed a liquidation from is one of them, and that question came up
     the moment the hardcoded `xyz` was replaced by the venue's own list. Names, not a count, and
     only the namespaced ones - the hundred core markets are not news. */
  dexCoins: [...subscribed].filter((c) => c.includes(':')).sort(),
  recent: recent.length,
  fillsWs: hlFillsWsStatus(),
  twap: hlTwapStatus(),
  chain: hlChainStatus(),
  /* The desk watchlist: how many addresses, how many rows it has published, and whether the
     venue is refusing it. A quiet day and a broken watcher look identical without these. */
  desks: hlDepositsStatus(),
  /* Staking is rare enough - about one and a half rows a day - that a broken watcher and a quiet
     week look identical from outside for a long time. `actions` climbing with `belowFloor` is the
     shape of a working one on a normal day; `actions` flat for a week says the stream stopped
     carrying what this reads, and `pending` is the queue that has to survive every deploy. */
  stake: hlStakeStatus(),
  /* The threshold this feed is watching with, and the loudest ratio it has seen this hour -
     which is how the rule gets tuned against their channel instead of argued about. */
  surge: hlSurgeStatus(),
});

function flush(): void {
  if (!pending.length) return;
  const batch = pending;
  pending = [];
  for (const fn of listeners) {
    try { fn(batch); } catch { /* one bad listener must not stop the others */ }
  }
}

/* ONE LIQUIDATION IS MANY FILLS.
 *
 * A forced close is worked through the book, so it arrives as a burst of fills against the same
 * wallet and coin - one HYPE liquidation measured here was 136 of them, from $30 to $9,000,
 * totalling $903,850 within the same second. Emitting those raw would print a hundred and
 * thirty-six rows of noise and hide the one event that actually happened; only two of them even
 * cleared the feed's floor on their own.
 *
 * So fills are gathered per wallet-coin-side and released once the burst stops. The price is
 * volume-weighted, because that is the price the position actually closed at, and the timestamp
 * is the last fill's - the moment it finished. This is what the channels publish: one line, one
 * notional, one price.
 */
/* FOUR SECONDS, AND THE FIRST READING OF THE ARCHIVE WAS WRONG.
 *
 * An audit found seventeen pairs of rows for the same wallet, coin and side, every one of them
 * 2.8 to 3.0 seconds apart and splitting in the same ratio - 57.7K then 230.8K, 25.2K then 100.8K,
 * one in four then three in four. That reads exactly like one event cut in half by a window that
 * closed too early, and the window was widened to eight seconds on that reading.
 *
 * Then two of the pairs were taken back to the venue. Both are TWO ORDERS: XRP oid ...313482, one
 * fill, $25.2K at 00:46:17.965, and oid ...367461, eighteen fills, $100.8K at 00:46:21.002. Same
 * wallet, same mark, three seconds apart, different order ids. Hyperliquid liquidates a position in
 * TRANCHES - a first slice, then the remainder - and every fill inside one of those orders carries
 * the same millisecond. So two rows is not a defect. It is what happened, and the reference channel
 * prints it the same way.
 *
 * What the window is actually for is narrower, and it is still real: OUR two transports can deliver
 * one order's fills separately - a watched wallet's live updates, then the same order again in a
 * REST answer - and the key carries the order id, so the only thing a wider window can ever merge
 * is one order with itself. Four seconds covers that skew with room to spare; eight was paying
 * latency on every row for a fault that was not there.
 */
const BURST_MS = Number(process.env.HL_BURST_MS ?? 4000);
interface Burst { liq: HlLiquidation; notional: number; timer: NodeJS.Timeout }
const bursts = new Map<string, Burst>();

function collect(f: HlLiquidation, oid = ''): void {
  /* THE ORDER IS THE EVENT, and the gap timer never measured what it looked like it measured.
   *
   * A forced close is ONE order worked through the book, so its fills all carry the same oid and
   * land in the same millisecond - checked against a live cascade: three liquidations on one wallet
   * came back as 164 fills across three oids, each oid spanning 0.0 seconds, and summing each oid
   * on its own reproduced the reference channel's three rows to the cent ($335.02K at 0.191585,
   * $270.62K at 0.193447).
   *
   * Keying on wallet|coin|side alone merged all three into one, and BURST_MS did not save it: the
   * fills of a whole three-minute response are processed in one tight loop, so the 2.5s timer was
   * measuring OUR loop rather than the distance between the fills. Two liquidations sixty-six
   * seconds apart merged because nothing waited in between. The timer still exists, for the fills
   * of one order that arrive across two probes; it just no longer decides what an event IS. */
  const key = `${f.address}|${f.coin}|${f.side}|${oid}`;
  const held = bursts.get(key);
  if (held) {
    clearTimeout(held.timer);
    held.liq.size += f.size;
    held.notional += f.usd;
    held.liq.usd = held.notional;
    if (f.kind === 'close') held.liq.pnl = (held.liq.pnl ?? 0) + (f.pnl ?? 0);
    /* volume-weighted: the price the whole position came off at, not the last shred of it */
    held.liq.price = held.liq.size > 0 ? held.notional / held.liq.size : f.price;
    held.liq.dp = Math.max(held.liq.dp ?? 0, f.dp ?? 0);
    held.liq.ts = Math.max(held.liq.ts, f.ts);
    held.timer = setTimeout(() => { bursts.delete(key); release(held.liq, oid); }, BURST_MS);
    held.timer.unref?.();
    return;
  }
  const liq: HlLiquidation = { ...f };
  const timer = setTimeout(() => { bursts.delete(key); release(liq, oid); }, BURST_MS);
  timer.unref?.();
  bursts.set(key, { liq, notional: f.usd, timer });
}

/* HALF AN EVENT IS A WRONG NUMBER, NOT A SMALL ONE.
 *
 * Measured against the reference channel over 2026-08-25: their #xyz:CL row for 0xa72dc2 was
 * $104.75K and ours was $46.85K. The venue settles it - oid 526037898033 is TWENTY fills totalling
 * 1,253.826 at a volume-weighted 83.5404, exactly their number - and we had nine of those fills.
 *
 * The websocket snapshot is a COUNT, the last thirty fills of a wallet, and in a cascade a wallet
 * makes thirty fills in seconds: whatever slice of an order is inside that window is what this
 * feed published, as if it were the order. There is already a re-ask for exactly this
 * (hasFreshLiquidation -> restLookup), and it is gated on the REST budget - which is spent during
 * precisely the minute a cascade needs it.
 *
 * So a row that is about to be published is measured against the venue's own ledger first: one
 * read, for one wallet, for the order the row names. Not per fill - per EVENT, which is a handful
 * an hour even in a bad hour. If the venue answers, the row carries the order's true size, its
 * true volume-weighted price and every one of its fills marked seen, so no later probe can emit
 * the remainder as a second row. If it refuses or the budget is spent, the row goes out as it
 * stands: a slice published late is worse than a slice published now.
 */
const CONFIRM_USD = Number(process.env.HL_CONFIRM_USD ?? 25_000);
/* Its own allowance, so a cascade cannot spend the tape's lookups on confirmations - and small
   enough that it is a rounding error against the ceiling the sweep and the tape share. */
const CONFIRM_PER_MIN = Number(process.env.HL_CONFIRM_PER_MIN ?? 12);
let confirmsThisMinute = 0;
setInterval(() => { confirmsThisMinute = 0; }, 60_000).unref?.();

/**
 * The venue's own total for the order this row names.
 * @returns true when the row was corrected against the ledger.
 */
async function confirmOrder(liq: HlLiquidation, oid: string): Promise<boolean> {
  if (!oid || !liq.address) return false;
  /* ONLY A ROW THAT COULD ACTUALLY BE PUBLISHED IS WORTH A READ.
   *
   * The first hour in production asked 73 times to publish ONE row: a voluntary close is collected
   * whatever its size and then dropped at the million-dollar floor, so the allowance was being
   * spent on exits nobody was ever going to see - and 35 confirmations were skipped for want of
   * that allowance, some of them liquidations. A close is only asked about once it is within
   * reach of its own floor even before the missing fills are added; the quarter is the same
   * fraction CLOSE_PROBE_USD uses, and for the same measured reason. */
  const floor = liq.kind === 'close' ? Math.max(CONFIRM_USD, CLOSE_USD / 4) : CONFIRM_USD;
  if (liq.usd < floor) return false;
  if (confirmsThisMinute >= CONFIRM_PER_MIN || !restBudget()) { status.confirmSkipped++; return false; }
  confirmsThisMinute++;
  lookupsThisMinute++;
  status.confirmAsks++;
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify({
        type: 'userFillsByTime',
        user: liq.address,
        /* The order's own minute, either side: a forced close's fills all carry one millisecond,
           and a tranche of it can land three seconds later. */
        startTime: liq.ts - 60_000,
        endTime: liq.ts + 60_000,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      if (res.status === 429) refusedThisMinute++;
      status.confirmFails++;
      return false;
    }
    const fills = await res.json() as Array<Record<string, any>>;
    if (!Array.isArray(fills)) { status.confirmFails++; return false; }
    let size = 0;
    let usd = 0;
    let pnl = 0;
    let dp = liq.dp ?? 0;
    const tids: string[] = [];
    for (const fill of fills) {
      if (String(fill?.oid ?? '') !== oid) continue;
      if (String(fill?.coin ?? '') !== liq.coin) continue;
      /* The same test the ingest path applies: a forced fill belongs to its own victim, and a
         voluntary close is recognised by `dir`. */
      if (liq.kind === 'close') {
        if (fill?.liquidation) continue;
        if (!/^Close /i.test(String(fill?.dir ?? ''))) continue;
      } else {
        if (!fill?.liquidation) continue;
        if (String(fill.liquidation.liquidatedUser ?? '').toLowerCase() !== liq.address.toLowerCase()) continue;
      }
      const px = Number(fill.px);
      const sz = Math.abs(Number(fill.sz));
      if (!Number.isFinite(px) || !Number.isFinite(sz) || sz <= 0) continue;
      size += sz;
      usd += px * sz;
      dp = Math.max(dp, decimalsOf(String(fill.px)));
      tids.push(String(fill.tid ?? `${fill.hash}:${fill.oid}`));
      pnl += Number(fill.closedPnl) || 0;
    }
    if (!(size > 0) || !(usd > 0)) { status.confirmFails++; return false; }
    /* EVERY FILL OF THIS ORDER IS NOW SPOKEN FOR. Without this the fills we had never seen would
       arrive on the next probe and be published as a second, smaller row for the same event. */
    for (const tid of tids) seenFills.add(tid);
    const grew = usd > liq.usd * 1.01;
    liq.size = size;
    liq.usd = usd;
    liq.price = usd / size;
    liq.dp = dp;
    /* REPLACED, not added to: the realised profit of the fills we happened to hold is a fraction
       of the order's, and adding the ledger's total to it would print the sum of the two. */
    if (liq.kind === 'close') liq.pnl = pnl;
    if (grew) status.confirmGrew++;
    return true;
  } catch {
    status.confirmFails++;
    return false;
  }
}

/* The floor applies to the WHOLE event, not to its pieces. A close is worked through the book the
   same way a liquidation is, so judging each fill would drop a five-million-dollar exit for having
   arrived in forty parts. */
function release(liq: HlLiquidation, oid = ''): void {
  /* Measured against the venue before it is published - see confirmOrder. The row waits on one
     read; everything else about the pipeline is unchanged, and a refusal publishes what we have. */
  void confirmOrder(liq, oid).catch(() => false).finally(() => releaseNow(liq));
}

function releaseNow(liq: HlLiquidation): void {
  /* Both floors, and the profit is the binding one: the size keeps a lucky scalp off the feed,
     the profit is what the reference actually publishes on. */
  if (liq.kind === 'close' && (liq.usd < CLOSE_USD || (liq.pnl ?? 0) < CLOSE_PNL)) return;
  /* Back to the precision the venue actually quoted - see decimalsOf. Done here rather than in the
     formatter because it is a fact about the DATUM, not about how it is displayed: every consumer
     of this row, including the recording on disk, should carry the honest number. */
  if (liq.dp != null && Number.isFinite(liq.price)) {
    liq.price = Number(liq.price.toFixed(quoteDecimals(liq.price, liq.dp)));
  }
  push(liq);
}

function push(liq: HlLiquidation): void {
  recent.push(liq);
  if (recent.length > KEEP) recent.splice(0, recent.length - KEEP);
  pending.push(liq);
  record(liq);
  status.found++;
  if (!emitTimer) {
    emitTimer = setInterval(() => {
      if (!pending.length) return;
      flush();
    }, EMIT_MS);
    emitTimer.unref?.();
  }
}

/* `dir` on a forced fill reads "Close Long" / "Close Short" for the market path and
   "Liquidated Isolated Short" for the backstop one. Both name the side that was HELD, which is the
   side that got liquidated - the direction of the resulting print is the opposite of it. */
function sideOf(dir: string, side: string): 'long' | 'short' {
  const d = String(dir).toLowerCase();
  if (d.includes('long')) return 'long';
  if (d.includes('short')) return 'short';
  return side === 'A' ? 'long' : 'short';
}

/* ASK ABOUT A WINDOW, NOT A LIFETIME.
 *
 * `userFills` returns the last two thousand fills - 662 KB per address, half a second to a
 * second each. At the measured rate that is ninety megabytes an hour of mostly ancient history,
 * and firing them concurrently is what produced a quarter of the probes erroring. `userFillsByTime`
 * with a three-minute floor answers the same question in about 1.3 KB: five hundred times smaller,
 * and it cannot contain anything we have already seen. */
const FILL_WINDOW_MS = 180_000;

/* HOW FAR BACK A SNAPSHOT MAY REACH before what it holds stops being news.
 *
 * REST is asked for a window; the socket answers with a COUNT - the last thirty fills, a median of
 * four hours back - so the two need different floors or a wallet seen for the first time would
 * replay its morning into a live feed. Fifteen minutes is wide enough to pick up an event the
 * rotation was too busy to catch when it happened, and narrow enough that a row still reads as
 * something that is happening. */
const WS_REACH_MS = Number(process.env.HL_WS_REACH_MS ?? 15 * 60_000);

/* Lookups run through a short queue rather than all at once. Twenty large trades can land in the
 * same second and each carries two addresses; forty simultaneous requests is what the endpoint
 * refused, not the volume itself. */
/* WEIGHTED, not first-come.
 *
 * A cascade puts thousands of qualifying trades on the tape in a minute, far more than the lookup
 * ceiling allows, and FIFO spends the whole budget on whoever printed first - which in a busy
 * market is the market makers, since they are in every trade. The wallets being taken apart arrive
 * throughout the minute and were simply dropped. Ordering by the size of the print that raised the
 * probe means the ceiling, when it bites, bites the least interesting candidates. */
const queue: Array<{ addr: string; usd: number }> = [];
const queued = new Set<string>();
/* Candidates the address cache turned away, waiting for its window to pass - see enqueue. */
const deferred = new Map<string, { usd: number; at: number }>();
const DEFERRED_MAX = Number(process.env.HL_DEFERRED_MAX ?? 400);
let running = 0;
const CONCURRENCY = 3;

/* Spaced, not just capped. Adding the frequency trigger doubled the probe rate and errors came
   back - not because the total is too high (fifty-five lookups a minute against a budget of
   ninety) but because they arrive in bursts: a cascade names the same dozen wallets in the same
   second. A minimum gap between requests smooths the burst without dropping any of it. */
const MIN_GAP_MS = 120;
let lastSentAt = 0;

function pump(): void {
  while (running < CONCURRENCY && queue.length) {
    const wait = Math.max(0, lastSentAt + MIN_GAP_MS - Date.now());
    if (wait > 0) {
      setTimeout(pump, wait).unref?.();
      return;
    }
    /* Biggest first. The queue is short - it drains at eight a second - so a linear pick costs
       nothing and avoids a heap for a list that rarely holds more than a few dozen. */
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i]!.usd > queue[bi]!.usd) bi = i;
    const { addr, usd } = queue.splice(bi, 1)[0]!;
    queued.delete(addr);
    lastSentAt = Date.now();
    running++;
    void lookup(addr, usd).finally(() => { running--; pump(); });
  }
}

/** Ask about this address soon, at most once per TTL, without blocking the socket. */
function enqueue(address: string, usd = 0): void {
  const now = Date.now();
  if (now - minuteStartedAt > 60_000) {
    /* THE MINUTE THAT JUST ENDED IS THE EVIDENCE. Grow only when the budget was actually
       exhausted - a quiet minute that used half its allowance proves nothing about whether more
       would have been allowed, and raising the ceiling on that would drift it upward until the
       next cascade discovers the real limit the expensive way. */
    const wanted = lookupsThisMinute >= lookupCeiling;
    const rate = lookupsThisMinute > 0 ? refusedThisMinute / lookupsThisMinute : 0;
    if (rate > REFUSE_CUT_ABOVE) {
      /* Nearly everything refused. Either the venue is genuinely shut to us or something else on
         this box is spending the whole allowance; either way more requests will not help. */
      lookupCeiling = Math.max(LOOKUP_MIN, Math.floor(lookupCeiling * 0.7));
      status.backoffs++;
    } else if (wanted && rate < REFUSE_GROW_BELOW) {
      lookupCeiling = Math.min(LOOKUP_MAX, lookupCeiling + LOOKUP_STEP);
    }
    status.refuseRate = Math.round(rate * 100);
    status.ceiling = lookupCeiling;
    minuteStartedAt = now;
    lookupsThisMinute = 0;
    refusedThisMinute = 0;
  }
  /* WHY a probe was refused, counted separately. "probes 195, lookups 127" says sixty-eight were
     dropped and nothing about which reason, and the two want opposite fixes: the ceiling biting
     means the budget is too small for a cascade, while the address cache biting means the same
     wallets are simply being named over and over, which is correct and costs nothing. */
  /* THE FREE REFUSALS ARE COUNTED FIRST, and the order is the point rather than tidiness. The
     ceiling was tested before the address cache, so every probe for a wallet we had asked about
     two seconds ago - which costs nothing and was always going to be refused - was tallied as the
     ceiling biting. `cappedMin` is the number that says "the budget is too small"; it has to count
     only the probes the budget actually turned away. */
  const last = askedAt.get(address) ?? 0;
  if (now - last < ADDR_TTL_MS) {
    /* ASKED RECENTLY IS NOT THE SAME AS ANSWERED ABOUT THIS.
     *
     * The cache exists so a wallet trading twenty times a minute costs one lookup, and for a market
     * maker that is exactly right. For a victim it is a hole: asked at T minus twelve seconds,
     * liquidated at T, and then SILENT - a wallet that has just been closed out has nothing left to
     * trade with - so no later print raises it again and the event is never seen. That is the shape
     * of the ten misses the census found in one BTC cascade.
     *
     * A candidate turned away by the cache is remembered rather than dropped, and asked the moment
     * its window expires. It costs one lookup from a budget running at half. */
    status.cachedTtl++;
    const held = deferred.get(address);
    if (!held || usd > held.usd) deferred.set(address, { usd, at: last });
    if (deferred.size > DEFERRED_MAX) {
      /* Bounded by SIZE, the rule the queue already uses: what falls off is the least interesting
         thing waiting, not the newest. */
      let smallestKey = null;
      let smallestUsd = Infinity;
      for (const [k, v] of deferred) if (v.usd < smallestUsd) { smallestUsd = v.usd; smallestKey = k; }
      if (smallestKey) deferred.delete(smallestKey);
    }
    return;
  }
  deferred.delete(address);
  if (queued.has(address)) { status.alreadyQueued++; return; }
  /* THE CEILING IS NO LONGER THE DOOR. It used to be: a probe that could not have a REST lookup
     this minute was dropped here, and on production that was six hundred candidates a minute
     turned away against a ceiling of thirty. The socket channel answers the same question without
     touching the metered budget, so a candidate is admitted when EITHER door has room, and only
     turned away when both are full. */
  if (!hlFillsWsReady() && lookupsThisMinute >= lookupCeiling) { status.cappedMin++; return; }
  askedAt.set(address, now);
  if (askedAt.size > 5000) {
    for (const [k, t] of askedAt) { if (now - t > ADDR_TTL_MS * 4) askedAt.delete(k); }
  }
  queued.add(address);
  queue.push({ addr: address, usd });
  pump();
}

/**
 * ONE WALLET, ASKED THROUGH WHICHEVER DOOR IS OPEN.
 *
 * The question - "was this wallet's last trade a forced one" - has two answers of identical shape,
 * and the cheap one is tried first. See src/live/hlFillsWs.ts: a `userFills` subscription opens
 * with a snapshot of the wallet's last thirty fills, carrying the same `liquidation` object, and
 * costs nothing from the /info weight budget that the liquidation map is also spending.
 *
 * REST is still here and still matters, for two different reasons:
 *
 *   - the socket can be down, or its own governor full, and a feed with one transport is a feed
 *     that goes quiet when that transport does;
 *   - THIRTY FILLS IS NOT ALWAYS THE WHOLE EVENT. A forced close is worked through the book in
 *     pieces - one measured here was 136 fills - so a snapshot can hold the tail of a liquidation
 *     and none of its head, which would publish $60K of a $190K event. When the snapshot says
 *     "liquidation" the wallet is asked again over REST, which returns the window rather than a
 *     count, and that is the number the row is built from.
 *
 * The second is why the WS answer is not simply ingested and forgotten: detection is cheap and
 * wants to be everywhere, measurement is rare and has to be exact.
 */
async function lookup(address: string, usd = 0): Promise<void> {
  status.lookups++;
  const fills = await hlAskFills(address, usd);
  if (fills) {
    status.wsAnswers++;
    /* THE SNAPSHOT IS A COUNT, AND A BIG CLOSE DOES NOT FIT IN IT.
     *
     * Thirty fills is the whole answer for a liquidation of forty and a QUARTER of the answer for a
     * voluntary exit of a hundred and thirty. Measured against the venue's own ledger: one wallet
     * closed $5.058M of ETH in 132 fills at 16:38:50 and this feed printed $2.15M of it, with the
     * realised profit short by exactly the same fraction - because only the tail of the order was
     * in the snapshot and the rest of it was never asked for. Two of our own processes watching the
     * same event printed two different numbers, which is the tell: each had a different slice.
     *
     * A number that is wrong is worse than a row that is missing, so the re-ask that liquidations
     * already had now covers a large close as well. It is bounded three ways - it needs a FRESH
     * close, one already worth a quarter of the publishing floor before the missing fills are
     * added, and room in the REST budget - so a market maker's ordinary exits cost nothing and the
     * handful of rows a day that reach this feed are measured against the venue's own window. */
    if ((hasFreshLiquidation(address, fills) || hasFreshClose(fills)) && restBudget()) {
      status.wsConfirms++;
      if (await restLookup(address)) return;
    }
    ingestFills(address, fills, WS_REACH_MS);
    return;
  }
  if (!restBudget()) { status.cappedMin++; return; }
  await restLookup(address);
}

/* A close worth asking the venue about properly. A quarter of the publishing floor, because the
   snapshot holds a FRACTION of the order and the fraction measured against the venue's own ledger
   has been as low as a fifth - so a $250K sighting can be a $5M exit, and anything smaller cannot
   reach the floor even if the snapshot held a tenth of it. */
const CLOSE_PROBE_USD = Number(process.env.HL_CLOSE_PROBE_USD ?? CLOSE_USD / 4);

/**
 * Does this answer name a voluntary close, big enough to publish, that we have not measured yet?
 *
 * Summed per ORDER rather than per fill: the whole reason this exists is that one exit arrives as
 * a hundred and thirty small fills, none of which is interesting on its own.
 */
function hasFreshClose(fills: Array<Record<string, any>>): boolean {
  const floor = Date.now() - WS_REACH_MS;
  const byOrder = new Map<string, number>();
  for (const f of fills) {
    if (f?.liquidation) continue;
    if (!/^Close /i.test(String(f?.dir ?? ''))) continue;
    const ts = Number(f.time);
    if (!Number.isFinite(ts) || ts < startedAt || ts < floor) continue;
    if (seenFills.has(String(f.tid ?? `${f.hash}:${f.oid}`))) continue;
    const usd = Math.abs(Number(f.sz)) * Number(f.px);
    if (!Number.isFinite(usd)) continue;
    const oid = String(f.oid ?? '');
    const sum = (byOrder.get(oid) ?? 0) + usd;
    if (sum >= CLOSE_PROBE_USD) return true;
    byOrder.set(oid, sum);
  }
  return false;
}

/** Does this answer name a forced close we have not already published? */
function hasFreshLiquidation(address: string, fills: Array<Record<string, any>>): boolean {
  const me = address.toLowerCase();
  const floor = Date.now() - WS_REACH_MS;
  for (const f of fills) {
    if (!f?.liquidation) continue;
    if (String(f.liquidation.liquidatedUser ?? '').toLowerCase() !== me) continue;
    const ts = Number(f.time);
    if (!Number.isFinite(ts) || ts < startedAt || ts < floor) continue;
    if (!seenFills.has(String(f.tid ?? `${f.hash}:${f.oid}`))) return true;
  }
  return false;
}

/** Is there room in this minute's REST allowance? The socket has its own, and it is far wider. */
function restBudget(): boolean {
  return lookupsThisMinute < lookupCeiling;
}

/** @returns whether the venue answered. A refusal sends the caller back to what it already had. */
async function restLookup(address: string): Promise<boolean> {
  lookupsThisMinute++;
  status.restLookups++;
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify({ type: 'userFillsByTime', user: address, startTime: Date.now() - FILL_WINDOW_MS }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      status.errors++;
      status.lastErrStatus = res.status;
      /* THE ONLY HONEST SIGNAL. Cut on the refusal itself rather than on a rate computed after the
         fact - by the time a ratio moves, the minute that caused it is already spent. */
      /* A refusal is ROUTINE now and costs a round trip - counted for the minute's rate, and
         nothing else. It does not lower the ceiling on its own and it no longer stands the map
         sweep down: at a third refused by design, doing that would keep the sweep permanently
         idle over something that is not an emergency. */
      if (res.status === 429) refusedThisMinute++;
      /* A REFUSED LOOKUP IS NOT AN ANSWERED ONE.
       *
       * The address was stamped into the cache before the request went out, so a 429 used to retire
       * that wallet for the full twenty seconds - during a cascade, which is when the venue refuses
       * and when the wallet matters. Its fills stay visible for three minutes, so forgetting the
       * stamp lets the next qualifying trade ask again, which in a cascade is immediately. */
      askedAt.delete(address);
      return false;
    }
    const fills = await res.json() as Array<Record<string, any>>;
    if (!Array.isArray(fills)) return false;
    ingestFills(address, fills, FILL_WINDOW_MS);
    return true;
  } catch {
    status.errors++;
    return false;
  }
}

/**
 * FILLS IN, EVENTS OUT - and it does not care which door they came through.
 *
 * `reach` is how far back a fill may be and still be published. REST is asked for a window and
 * cannot return more than it; a websocket snapshot is a COUNT - the last thirty fills, reaching a
 * median of four hours - so without this a wallet first seen at noon would replay its whole
 * morning into a live feed as if it had just happened.
 */
function ingestFills(address: string, fills: Array<Record<string, any>>, reach: number): void {
  const floor = Date.now() - reach;
  for (const f of fills) {
      if (!f?.liquidation) {
        /* A voluntary close, out of the same response. `dir` names it, `closedPnl` prices it. */
        const dir = String(f?.dir ?? '');
        if (!/^Close /i.test(dir)) continue;
        const ts2 = Number(f.time);
        if (!Number.isFinite(ts2) || ts2 < startedAt || ts2 < floor) continue;
        const tid2 = String(f.tid ?? `${f.hash}:${f.oid}`);
        if (seenFills.has(tid2)) continue;
        seenFills.add(tid2);
        const px2 = Number(f.px);
        const sz2 = Math.abs(Number(f.sz));
        if (!Number.isFinite(px2) || !Number.isFinite(sz2) || sz2 <= 0) continue;
        collect({
          ts: ts2,
          coin: String(f.coin),
          price: px2,
          size: sz2,
          usd: px2 * sz2,
          side: sideOf(dir, String(f.side ?? '')),
          address: address.toLowerCase(),
          method: 'close',
          kind: 'close',
          pnl: Number(f.closedPnl) || 0,
          dp: decimalsOf(String(f.px)),
        }, String(f.oid ?? ''));
        continue;
      }
      const tid = String(f.tid ?? `${f.hash}:${f.oid}`);
      if (seenFills.has(tid)) continue;
      /* Only the fill's OWN victim. The same tid reaches us from the counterparty too, and
         attributing it to whoever we happened to ask first would name the wrong wallet. */
      const victim = String(f.liquidation.liquidatedUser ?? '').toLowerCase();
      if (victim !== address.toLowerCase()) continue;
      const ts = Number(f.time);
      /* Only what happened since we started watching, and only inside this answer's reach. A
         wallet's fills go back further than either transport was asked about, and replaying its
         history into a live feed the first time we see it would print old liquidations as if they
         had just happened. */
      if (!Number.isFinite(ts) || ts < startedAt || ts < floor) continue;
      seenFills.add(tid);
      if (seenFills.size > SEEN_MAX) {
        let n = 0;
        for (const k of seenFills) { seenFills.delete(k); if (++n >= SEEN_MAX / 2) break; }
      }
      const price = Number(f.px);
      const size = Math.abs(Number(f.sz));
      if (!Number.isFinite(price) || !Number.isFinite(size) || size <= 0) continue;
      collect({
        ts,
        coin: String(f.coin),
        price,
        size,
        usd: price * size,
        side: sideOf(String(f.dir ?? ''), String(f.side ?? '')),
        address: victim,
        method: String(f.liquidation.method ?? 'market'),
        kind: 'liq',
        dp: decimalsOf(String(f.px)),
      }, String(f.oid ?? ''));
  }
}

let startedAt = 0;

/** The coins worth watching: the busiest, since a trade has to be large to be worth a lookup. */
/* WHICH COINS TO LISTEN TO, and it must not be decided once by a request that can be refused.
 *
 * This asked the venue for the universe by volume, and on any failure returned a hardcoded ten.
 * The failure it hits in practice is a 429 at boot - this process starts the liquidation-map sweep
 * at the same moment, so the first seconds are exactly when the budget is tightest - and the
 * consequence was silent and permanent: the feed spent the rest of its life watching ten coins
 * with no ENA, no ZRO and no FARTCOIN, three of the names the reference channel published that
 * day. Nothing said so; the status line read `coins: 10` and nobody was looking at it.
 *
 * Now it retries before giving up, and startHlLiq re-asks later if it had to fall back - so a
 * refused boot costs a few minutes of narrow coverage instead of a whole run. */
async function topCoins(limit: number, tries = 4): Promise<string[]> {
  for (let i = 0; i < tries; i++) {
    const got = await topCoinsOnce(limit);
    if (got) return got.concat(await dexCoins());
    await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
  }
  return [];
}

/* THE BUILDER DEXES BELONG ON THE TAPE TOO - ALL OF THEM, AND NOT BY NAME.
 *
 * `xyz` is the stocks and commodities book, and it is not a curiosity: the reference channel
 * publishes its liquidations and its TWAPs beside everything else, and this feed has recorded
 * xyz liquidations for weeks - found the roundabout way, through a victim who also traded a coin
 * we were watching. Watching the book directly is what makes them arrive on their own.
 *
 * IT WAS HARDCODED TO `xyz` AND THE VENUE HAS ELEVEN. Their channel printed two `io:SNDK`
 * liquidations - EntropyIO, a two-asset dex - inside one forwarded window, and nothing here was
 * listening to that book at all. A list of dex names written into this file is a list that is
 * wrong the day somebody deploys the twelfth, so the names are ASKED FOR (`perpDexs`) and the
 * environment variable is now an override rather than the source of truth.
 *
 * BOUNDED BY WHAT ACTUALLY TRADES, not by the number of books. Every extra market is a
 * subscription and a share of one vCPU, and most of these dexes turn over less in a day than the
 * fifth-largest perp does in an hour - so a dex contributes only markets above a volume floor, at
 * most a dozen each, and the whole tail is capped. A dex with nothing trading on it costs one
 * question at boot and no subscriptions.
 */
const DEX_COINS = Number(process.env.HL_LIQ_DEX_COINS ?? 12);
/* The whole builder tail, against ~100 core markets. Enough for every dex that has a real book;
   small enough that it cannot crowd the majors off a one-vCPU box. */
const DEX_TOTAL = Number(process.env.HL_LIQ_DEX_TOTAL ?? 40);
/* A day's turnover under this is a market nobody is being liquidated on. */
const DEX_MIN_VOL = Number(process.env.HL_LIQ_DEX_MIN_VOL ?? 1_000_000);
/* An explicit list wins - for a box that must watch one book and nothing else. Empty means ASK. */
const DEXES = String(process.env.HL_LIQ_DEXES ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** The builder dexes the venue currently lists. `perpDexs` answers with a null for core first. */
async function dexNames(): Promise<string[]> {
  if (DEXES.length) return DEXES;
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify({ type: 'perpDexs' }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return ['xyz'];
    const list = await res.json() as Array<{ name?: string } | null>;
    const names = (Array.isArray(list) ? list : [])
      .map((d) => String(d?.name ?? '').trim())
      .filter(Boolean);
    return names.length ? names : ['xyz'];
  } catch {
    /* The stocks book is the one this feed is known to need; the rest arrive on the next refresh. */
    return ['xyz'];
  }
}

async function dexCoins(): Promise<string[]> {
  if (!DEX_COINS || !DEX_TOTAL) return [];
  const out: string[] = [];
  for (const dex of await dexNames()) {
    if (out.length >= DEX_TOTAL) break;
    const got = await topCoinsOnce(DEX_COINS, dex, DEX_MIN_VOL);
    if (!got) continue;
    for (const c of got) {
      if (out.length >= DEX_TOTAL) break;
      out.push(c);
    }
  }
  return out;
}

async function topCoinsOnce(limit: number, dex = '', minVol = 0): Promise<string[] | null> {
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const [meta, ctxs] = await res.json() as [{ universe: Array<{ name: string }> }, Array<Record<string, any>>];
    const rows = (meta?.universe ?? []).map((u, i) => ({
      name: u.name,
      vol: Number(ctxs?.[i]?.dayNtlVlm ?? 0),
    }));
    const out = rows.filter((r) => r.name && Number.isFinite(r.vol) && r.vol >= minVol)
      .sort((a, b) => b.vol - a.vol).slice(0, limit).map((r) => r.name);
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/* The names to watch while the real list is being refused. Ten majors is better than nothing and
   worse than the forty this wants; startHlLiq keeps asking until it has the real one. */
const FALLBACK_COINS = ['BTC', 'ETH', 'SOL', 'HYPE', 'XRP', 'DOGE', 'PUMP', 'TRUMP', 'ZEC', 'SUI'];

/* Everything the socket is listening to, so a reconnect restores the list the refresh grew rather
   than the one the process booted with. */
const subscribed = new Set<string>();

function connect(coins: string[]): void {
  for (const c of coins) subscribed.add(c);
  /* THE SOCKET THIS HANDLER BELONGS TO, not whatever `ws` points at by the time it fires.
   *
   * This crashed the server, repeatedly and silently: a reconnect reassigns the module-level `ws`
   * while the previous socket is still opening, so the old socket's open handler ran and sent its
   * subscriptions down the NEW one - which had not finished connecting. undici throws
   * "Sent before connected" from inside an event listener, and a throw there is not caught by
   * anything: it reaches process.nextTick and takes the whole process down, live tape, recorder
   * and all. It is why the dev server was found dead twice today.
   *
   * So the handler talks to its own socket, does nothing if that socket has been superseded, and
   * a send failure is a dead socket rather than a fatal error. */
  const sock = new WebSocket(WS_URL);
  ws = sock;
  sock.addEventListener('open', () => {
    if (ws !== sock) { try { sock.close(); } catch { /* already gone */ } return; }
    retry = 0;
    status.connected = true;
    for (const c of subscribed) {
      try {
        sock.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: c } }));
      } catch {
        /* the reconnect path resubscribes everything */
      }
    }
    status.coins = subscribed.size;
  });
  sock.addEventListener('message', (ev: MessageEvent) => {
    if (ws !== sock) return;
    let msg: any;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg?.channel !== 'trades' || !Array.isArray(msg.data)) return;
    const now = Date.now();
    if (now - busyResetAt > BUSY_WINDOW_MS) { busy.clear(); seenOrders.clear(); busyResetAt = now; }
    /* Forget orders that finished working through the book a while ago. Swept on a timer rather
       than per fill so a quiet coin does not pay for a busy one. */
    if (now - ordersSweptAt > ORDER_TTL_MS) {
      ordersSweptAt = now;
      for (const [h, o] of orders) if (now - o.at > ORDER_TTL_MS) orders.delete(h);
    }
    for (const t of msg.data) {
      status.trades++;
      const usd = Number(t.px) * Number(t.sz);
      /* Before this loop's own thresholds, because the volume counter wants EVERY print rather
         than the ones big enough to probe a wallet about. */
      noteSurgeTrade(String(t.coin ?? ''), usd, String(t.side ?? ''), Number(t.time) || now);
      /* THE ORDER, ACCUMULATED. Every fill of one aggressing order carries the same hash, so this
         is the venue's own grouping rather than a guess at one - see the memo on PROBE_USD. */
      const hash = typeof t.hash === 'string' ? t.hash : '';
      let order: OpenOrder | null = null;
      if (hash) {
        order = orders.get(hash) ?? null;
        if (!order) { order = { usd: 0, at: now, users: new Set(), probed: false }; orders.set(hash, order); }
        if (Number.isFinite(usd)) order.usd += usd;
        order.at = now;
      }
      /* THE VICTIM IS THE AGGRESSOR, ALWAYS, so only one of the two names in a trade can be the
       * one liquidated - and we were asking about both.
       *
       * A forced close is a market order the venue submits on the account's behalf and works
       * through the resting book. The wallet being liquidated is therefore never the maker; it is
       * whoever crossed the spread. Probing both doubled the cost of every candidate and spent
       * half the budget, by construction, on counterparties who could not be the answer.
       *
       * Established rather than assumed, because getting the polarity backwards would mean probing
       * only makers and finding nothing at all. Public trades were matched against both
       * participants' own fills by tid, and the taker identified by Hyperliquid's own `crossed`
       * flag. Nine samples across both trade sides, all agreeing: `users` is [buyer, seller], and
       * `side` names which of them was aggressive. So a "B" trade was bought into - the buyer
       * crossed - and an "A" trade was sold into.
       *
       * A short being liquidated is forced BUYING and prints as an aggressive buy; a long being
       * liquidated is forced selling. Either way the victim is the one below. */
      const aggressor = typeof t.side === 'string' && (t.users ?? []).length === 2
        ? String(t.users[t.side === 'B' ? 0 : 1] ?? '').toLowerCase()
        : null;
      /* A ZERO HASH IS A TWAP SLICE, and the wallet working it is the one that crossed. Nothing
         else in this loop can see a TWAP: a slice is not placed by a signed action, so it names no
         transaction, and its fills are absent from `userFills` entirely - which is also why these
         trades used to look like a detector bug. See hlTwap.ts. */
      if (aggressor && /^0x0+$/.test(hash)) noteTwapSlice(aggressor, String(t.coin ?? ''));
      /* Is anyone in this order standing at their liquidation price? Asked once per fill rather
         than per participant, because it also lowers the threshold the ORDER has to clear. */
      let risky = false;
      if (order) {
        const risk = liqmapAtRisk();
        if (risk.size) for (const u of (t.users ?? [])) {
          if (typeof u === 'string' && risk.has(u.toLowerCase())) { risky = true; break; }
        }
      }
      /* BOTH sides. Either one of them may be the wallet that was forced out. */
      for (const u of (t.users ?? [])) {
        if (typeof u !== 'string' || !/^0x[0-9a-f]{40}$/i.test(u)) continue;
        const addr = u.toLowerCase();
        /* Only the taker is a candidate - see the memo above. The maker is still counted for the
           frequency tell and the distinct-order count, because those describe the wallet rather
           than this order. */
        if (!aggressor || addr === aggressor) order?.users.add(addr);
        if (hash) {
          const seen = seenOrders.get(addr);
          if (!seen) seenOrders.set(addr, { last: hash, n: 1 });
          else if (seen.last !== hash) { seen.last = hash; seen.n++; }
        }
        const n = (busy.get(addr) ?? 0) + 1;
        busy.set(addr, n);
        /* The frequency tell, and it repeats now. It used to be `n === BUSY_TRADES`, which is one
           chance per address per window - so if that single enqueue met the minute ceiling or the
           address cache, the wallet was never asked about again however long it went on being
           taken apart. Every further BUSY_TRADES prints is another chance. */
        if (n % BUSY_TRADES === 0) {
          status.probes++;
          enqueue(addr, Number.isFinite(usd) ? usd : 0);
        }
      }
      /* THE SIZE TELL, once the ORDER clears the line - once per order, not once per fill, which
         is what stops a hundred fills of one trade spending a hundred probes on it. Everyone who
         was in the order is asked about, carrying the order's own size so a capped minute spends
         what it has on the biggest events rather than the earliest. */
      if (order && !order.probed && order.usd >= (risky ? RISK_USD : PROBE_USD)) {
        order.probed = true;
        const risk = liqmapAtRisk();
        for (const addr of order.users) {
          const atRisk = risk.has(addr);
          /* A wallet at the cliff edge is never a maker, whatever the tape makes it look like. */
          if (!atRisk && order.usd < MAKER_EXEMPT_USD
            && (seenOrders.get(addr)?.n ?? 0) >= MAKER_ORDERS) { status.makers++; continue; }
          status.probes++;
          if (atRisk) status.risky++;
          enqueue(addr, order.usd + (atRisk ? RISK_BONUS : 0));
        }
      }
    }
  });
  /* Only the CURRENT socket may schedule a reconnect. A superseded one closing - which is the
     normal end of every reconnect - would otherwise null the live socket and queue a second
     connect, and two connects each spawn their own, which is a socket storm from one bounce. */
  const bounce = () => {
    if (ws !== sock) return;
    status.connected = false;
    try { sock.close(); } catch { /* already gone */ }
    ws = null;
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(retry++, 5));
    setTimeout(() => connect(coins), wait).unref?.();
  };
  sock.addEventListener('close', bounce);
  sock.addEventListener('error', bounce);
}

/* SAYING IT ONCE. The sweep re-reads the same position every twelve minutes and the mark moves
   under it constantly, so without a memory this would republish the same warning all day. Keyed by
   wallet and coin; a position that goes quiet and comes back is news again after the cooldown, and
   one that gets MATERIALLY closer is news immediately - halving the distance to a liquidation is a
   different statement from the one already made. */
const IMMINENT_COOLDOWN_MS = Number(process.env.HL_IMMINENT_COOLDOWN_MS ?? 4 * 3600_000);
const announced = new Map<string, { at: number; away: number }>();

function announceImminent(): void {
  const now = Date.now();
  for (const im of imminentLiquidations()) {
    const key = `${im.address}|${im.coin}`;
    const said = announced.get(key);
    if (said && now - said.at < IMMINENT_COOLDOWN_MS && im.away > said.away / 2) continue;
    announced.set(key, { at: now, away: im.away });
    collect({
      ts: now,
      coin: im.coin,
      price: im.liqPx,
      size: im.sz,
      usd: im.notional,
      side: im.side,
      address: im.address,
      method: 'imminent',
      kind: 'imminent',
      away: im.away,
    }, `imminent:${key}:${Math.round(now / 60_000)}`);
  }
  if (announced.size > 5000) {
    for (const [k, v] of announced) if (now - v.at > IMMINENT_COOLDOWN_MS * 2) announced.delete(k);
  }
}

/** Start watching. Safe to call more than once. */
/* HOW MANY MARKETS THE TAPE COVERS, and forty was another number set by the old budget.
 *
 * A liquidation is only seen if the wallet that took it turns up as an aggressor on a coin this
 * process is listening to - or, by luck, on some other coin the same wallet happened to trade,
 * since a fills lookup returns everything. Luck is what was carrying the small markets: measured
 * over two and a half hours against a second instance of this build, each one missed about one in
 * six of the other's finds, and the clearest example was a $53K CASHCAT liquidation that one box
 * saw only because the victim also traded a major.
 *
 * The tape names 251 distinct aggressors a minute across the top forty. The socket channel answers
 * 240 a minute and is currently spending 110 of them, so the room is there for the tail. */
export async function startHlLiq(coinLimit = Number(process.env.HL_LIQ_COINS ?? 100)): Promise<void> {
  if (started) return;
  started = true;
  startedAt = Date.now();
  /* Before the socket, so the first reader to connect is served the scrollback rather than an
     empty feed that fills over the following hour. */
  seedFromDisk();
  const asked = await topCoins(coinLimit);
  const coins = asked.length ? asked : FALLBACK_COINS.slice();
  status.coins = coins.length;
  status.fallbackCoins = !asked.length;
  status.ceiling = lookupCeiling;
  connect(coins);
  /* KEEP ASKING. On a fallback boot this is the difference between a few narrow minutes and a
     whole run watching ten coins; on a good boot it is the daily drift of the volume table, which
     is worth following since the list is what the feed can see at all. */
  const refresh = async () => {
    const fresh = await topCoins(coinLimit, status.fallbackCoins ? 4 : 1);
    if (!fresh.length) return;
    status.fallbackCoins = false;
    const added = fresh.filter((c) => !subscribed.has(c));
    if (!added.length) return;
    for (const c of added) {
      subscribed.add(c);
      try { ws?.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: c } })); } catch { /* the socket will resubscribe on reconnect */ }
    }
    status.coins = subscribed.size;
  };
  setInterval(() => { void refresh(); }, 5 * 60_000).unref?.();
  setTimeout(() => { void refresh(); }, 45_000).unref?.();
  /* The map's own tick is ten seconds and a sweep takes twelve minutes, so checking every half
     minute is far more often than the underlying data can change - it costs one pass over a few
     thousand cached positions and no requests at all. */
  setInterval(announceImminent, 30_000).unref?.();
  /* The deferred candidates, let back in as their windows expire. Two seconds is far finer than the
     twenty-second cache they are waiting on, so a wallet is asked within a moment of becoming
     askable rather than on the next print it happens to make - which, for somebody who has just
     been closed out, may never come. */
  setInterval(() => {
    if (!deferred.size) return;
    const now = Date.now();
    for (const [addr, held] of [...deferred]) {
      if (now - held.at < ADDR_TTL_MS) continue;
      deferred.delete(addr);
      enqueue(addr, held.usd);
    }
  }, 2000).unref?.();
  /* THE SOCKET CHANNEL, which is what this feed's coverage now rests on. */
  startHlFillsWs();
  /* TWAP STARTS, straight to the ring: an announced order is one event with an id of its own, so
     it needs none of collect()'s burst machinery - that exists to glue the many fills of one
     forced close back together. */
  /* Straight to the ring, like a TWAP: a deposit is one event with a hash of its own and needs
     none of collect()'s machinery, which exists to glue the many fills of one forced close. */
  startHlChain((d: ChainDeposit) => push({ ...d }), noteTwapOrder);
  /* AND THE DESKS, whose deposits the bridge cannot see: most of the reference's deposit rows
     never touch Arbitrum, and the wallets they land in hold nothing afterwards. See hlDeposits.ts
     for the two readings that were wrong before this one. Straight to the ring like a bridge row -
     one event, none of collect()'s burst machinery. */
  startHlDeposits((d) => push({ ...d } as HlLiquidation));
  /* Staking rows. NOT off the chain stream - that is a one-in-two-thousand sample and a staking
     action would never land in it; the watcher reads the leaderboard's staking BALANCES instead,
     which is why it is handed the same address list the deposit filter uses. Straight to the ring
     like a deposit: one event, none of collect()'s burst machinery. */
  startHlStake((e: StakeEvent) => push({ ...e }), () => [...liqmapTracked()]);
  startHlSurge((e: SurgeEvent) => push({ ...e }));
  startHlTwap((e: TwapStart) => push({
    ...e,
    /* The price a TWAP row carries is the mark it was PRICED at, not a print - the order has not
       traded through it yet. It is what makes the notional mean anything, so it is carried rather
       than left for the reader to divide. */
    price: e.size > 0 ? e.usd / e.size : 0,
  }));
  /* AND THE ONE THING BETTER THAN ASKING: NOT HAVING TO.
   *
   * A wallet the map has measured standing at its own liquidation price is the single most likely
   * row this feed will ever print, and the rotation is a minute wide while the event is
   * instantaneous. Those wallets get a slot of their own and hold it - their fills arrive as they
   * happen, and a liquidation reaches the feed in the same second rather than whenever the
   * rotation next comes round.
   *
   * Re-read on a short timer because the list is not stable: the mark moves, the sweep re-reads
   * the account, and who is at the edge changes with both. */
  const rewatch = () => {
    const risk = [...liqmapAtRisk()];
    if (!risk.length) return;
    hlWatchFills(risk, (addr, fills) => ingestFills(addr, fills as Array<Record<string, any>>, WS_REACH_MS));
  };
  setInterval(rewatch, 20_000).unref?.();
  setTimeout(rewatch, 15_000).unref?.();
}

/** Live prints, newest last. Returns an unsubscribe. */
export function subscribeHlLiq(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** What we already hold, for a joiner's seed. */
export function hlLiqRecent(limit = 120): HlLiquidation[] {
  return recent.slice(-limit);
}
