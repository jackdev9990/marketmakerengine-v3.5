/* Large deposits, from Hyperliquid's own transaction stream.
 *
 * The reference channel publishes them beside the liquidations - "Large Deposit - $3.07M by
 * Wintermute #1" - at roughly one every two hours, and they were the last thing in that channel
 * this feed could not see. A deposit is the one event here that is not about a position: it is a
 * desk arriving with money, which is the reading that comes BEFORE any of the others.
 *
 * WHERE IT COMES FROM, and this is the part worth writing down. Hyperliquid publishes a GLOBAL
 * transaction stream over the same public websocket everything else here uses:
 *
 *     { method: 'subscribe', subscription: { type: 'explorerTxs' } }
 *
 * Every signed action on the chain arrives on it - roughly fifteen a second, mostly orders - and
 * it costs nothing from the /info weight budget the liquidation map spends. Nothing in the docs
 * this build was written against mentions it; it was found by asking whether the thing existed.
 *
 * WHAT A DEPOSIT LOOKS LIKE ON IT. Not a bridge event: the $3.07M Wintermute row was, in that
 * account's own ledger, a `send` of USDC arriving one second before the channel published it. So
 * the event is USDC ARRIVING AT AN ACCOUNT, and it is recognised by SHAPE rather than by action
 * name - an action carrying a destination that is not its sender, and a USDC amount. Naming the
 * half-dozen action types that currently have that shape would be a list to maintain; the shape is
 * the thing that means "money moved".
 *
 * THE SCALE WAS MEASURED, NOT ASSUMED. `wei` on token 0 is 1e8, checked by taking one live action
 * off the stream and reading the same transfer back out of the recipient's ledger: the stream said
 * 9732713300 and the ledger said 97.327133.
 *
 * WHAT THE STREAM CANNOT SEE, AND WHY THERE IS A SECOND SOURCE. Of the last ten Large Deposits the
 * reference channel published, the venue's own ledger calls seven of them `send`, one
 * `spotTransfer` and two `deposit`. The first eight are signed actions and arrive here. The last
 * two are ARBITRUM BRIDGE CREDITS - the validators credit them when USDC crosses, nobody signs a
 * Hyperliquid action, and no amount of reading this stream will ever show them. They are the rows
 * their channel gives a [tx] link to.
 *
 * So the bridge is watched directly, from the other side. Checked against both of those two: the
 * depositor's Arbitrum address is the Hyperliquid account, the contract is bridge2, and the amounts
 * match to the dollar - $2,999,983 and $2,999,999 against their two "$3.00M" rows.
 *
 * TWO THINGS THIS HAS TO DO THAT ARE NOT OBVIOUS.
 *
 * EVERY TRANSACTION ARRIVES TWICE. The stream delivers each one two times with the same hash -
 * measured over an eleven-row sample, six distinct hashes, five of them doubled. Without a dedupe
 * every deposit would be published twice, and a feed that says the same thing twice is a feed
 * nobody trusts on the third.
 *
 * AND MOST LARGE ARRIVALS ARE NOT DEPOSITS. Exchange hot wallets and bridge relays move eight
 * figures through themselves all day: one address in the sample took $200,000 from the system and
 * forwarded it four seconds later, and it does that continuously. The reference channel does not
 * publish those because it only publishes for the desks it has NAMED - Wintermute, Cumberland,
 * Abraxas. We have no label book, but we do have the question behind it already answered: the
 * liquidation sweep tracks the venue's largest accounts by value, and a deposit is only news when
 * it lands on one of those. A relay is not on the leaderboard; a desk is.
 */

import { liqmapTracked } from '../liqmap/worker.js';

/** What the feed is handed. Shaped like every other row so it travels the same pipe. */
export interface ChainDeposit {
  ts: number;
  coin: string;
  side: 'long' | 'short';
  size: number;
  usd: number;
  /** the account the money ARRIVED at - the row is about the receiver, as theirs is */
  address: string;
  /** where it came from, which is worth a click of its own */
  from: string;
  method: string;
  kind: 'deposit';
  price: number;
  hash?: string;
}

/* $2.5M, measured off the reference channel: 241 deposits in twenty days and the smallest was
   $2.53M. See tools/hyperdash-flows-thresholds.mjs. */
const DEPOSIT_USD = Number(process.env.HL_DEPOSIT_USD ?? 2_500_000);

/* The desk filter, and it is checkable rather than assumed: every account the reference channel
   named in twenty days - Wintermute #1, Cumberland #1 and #2, Abraxas #2, Fasanara - is on the
   public leaderboard with $26M to $156M of account value, and none of the eight relay addresses a
   sixteen-minute capture of the stream showed money arriving at is on it at all. Set 0 to watch
   every arrival, which is what to do when the feed has gone quiet and the question is whether the
   floor or the filter is the reason. */
const TRACKED_ONLY = process.env.HL_DEPOSIT_TRACKED_ONLY !== '0';

const WS_URL = 'wss://rpc.hyperliquid.xyz/ws';

/* THE OTHER SIDE OF THE BRIDGE. One JSON-RPC call every half minute over a range of Arbitrum
   blocks, asking only for USDC transfers whose destination is Hyperliquid's bridge - so the node
   does the filtering and the answer is a handful of logs however busy the chain is. */
const ARB_RPC = process.env.ARB_RPC ?? 'https://arb1.arbitrum.io/rpc';
const ARB_USDC = '0xaf88d065e77c8cc2239327c5edb3a432268e5831';
const HL_BRIDGE = (process.env.HL_BRIDGE ?? '0x2df1c51e09aecf9cacb7bc98cb1742757f163df7').toLowerCase();
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
/* USDC on Arbitrum is the ordinary six-decimal token, unlike the eight this venue uses inside. */
const ARB_USDC_DECIMALS = 1e6;
const BRIDGE_POLL_MS = Number(process.env.HL_BRIDGE_POLL_MS ?? 30_000);
/* A public node will refuse a very wide getLogs, and after a restart the gap could be enormous.
   Anything older than a few minutes is not news anyway. */
const BRIDGE_MAX_BLOCKS = Number(process.env.HL_BRIDGE_MAX_BLOCKS ?? 9_000);

/* USDC is token 0 on the spot side and its wei are 1e8. Every other token would need its own
   scale and a price, and a deposit denominated in something else is not what the reference
   publishes, so this reads USDC and nothing else. */
const USDC_WEI = 1e8;

type Handler = (d: ChainDeposit) => void;
/* A TWAP placement carries no value, so it is not a deposit and does not travel this module's own
   pipe - it is handed to the TWAP watcher, which knows what to do with a wallet. */
type TwapHandler = (address: string) => void;

const status = {
  running: false,
  /** the bridge half: polls made, logs seen, rows published */
  bridgePolls: 0,
  bridgeLogs: 0,
  bridgePublished: 0,
  bridgeErrors: 0,
  bridgeBlock: 0,
  txs: 0,
  moves: 0,
  /** cleared the size floor but landed somewhere this install does not track as a large trader */
  untracked: 0,
  /** the stream's own double delivery */
  duplicates: 0,
  published: 0,
  /** twapOrder actions handed to the TWAP watcher */
  twaps: 0,
  lastTx: 0,
  reconnects: 0,
};

/* Seen hashes, for the double delivery. Bounded: a transaction that has not come back within a few
   thousand of its neighbours is not coming back. */
const seen = new Set<string>();
const SEEN_MAX = 4000;

export const hlChainStatus = () => ({ ...status });

/** The USDC amount an action moves, or NaN if it does not move USDC. */
export function usdcMoved(action: Record<string, any>): number {
  if (!action || typeof action !== 'object') return NaN;
  /* System actions carry an integer `wei` and a numeric token id. */
  if (action.token === 0 && action.wei != null) {
    const v = Number(action.wei) / USDC_WEI;
    return Number.isFinite(v) ? v : NaN;
  }
  /* Signed actions carry a decimal string. `spotSend` names the token as "USDC:0x..."; `usdSend`
     names no token at all because USDC is the only thing it can move. */
  const amt = Number(action.amount ?? action.usdc);
  if (!Number.isFinite(amt)) return NaN;
  const tok = action.token;
  if (tok == null) return amt;
  if (typeof tok === 'string' && /^usdc\b|^usdc:/i.test(tok)) return amt;
  return NaN;
}

/** The wallet that placed a TWAP, or null if this transaction is not a placement. */
export function twapOrderUser(tx: Record<string, any>): string | null {
  if (tx?.action?.type !== 'twapOrder') return null;
  const who = String(tx.user ?? '').toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(who) ? who : null;
}

/** Is this action money ARRIVING somewhere, rather than moving inside one account? */
export function arrivalOf(tx: Record<string, any>): { to: string; from: string } | null {
  const a = tx?.action;
  const to = String(a?.destination ?? '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(to)) return null;
  /* `user` on a system action is the system address that signed it, and the real sender is the
     action's own `user` when it carries one. Either way, a transfer whose destination is its own
     sender is an account moving money between its own books - spot to perp, perp to vault - and
     that is not an arrival. */
  const from = String(a?.user ?? tx?.user ?? '').toLowerCase();
  if (!from || from === to) return null;
  return { to, from };
}

let ws: WebSocket | null = null;
let handler: Handler | null = null;
let onTwap: TwapHandler | null = null;
let retry = 0;

function open(): void {
  try {
    ws = new WebSocket(WS_URL);
  } catch {
    schedule();
    return;
  }
  ws.onopen = () => {
    retry = 0;
    status.running = true;
    ws?.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'explorerTxs' } }));
  };
  ws.onerror = () => { /* onclose does the reconnecting */ };
  ws.onclose = () => {
    status.running = false;
    schedule();
  };
  ws.onmessage = (m: MessageEvent) => {
    let j: unknown;
    try { j = JSON.parse(String(m.data)); } catch { return; }
    /* MEASURED 2026-08-24, AND IT CHANGES WHAT THIS STREAM IS FOR: it is a SAMPLE, not a feed.
       Captured 45 seconds of it with each transaction's own block height, then asked the explorer
       for those same blocks: eight of them, and the stream had delivered exactly ONE transaction
       from each against real counts of 1,271 to 3,486. Roughly one twentieth of one per cent.
       That is why the deposit path below leans on the Arbitrum bridge poll, which reads every
       transfer into the bridge contract and misses nothing; what arrives here is a bonus on top of
       it, and anything that exists ONLY here - HYPE staking was tried - will essentially never be
       seen. See reference/LIQUIDATIONS.md.

       The stream sends a bare ARRAY of transactions. It is not wrapped in the {channel, data}
       envelope the rest of Hyperliquid's websocket uses, which is the one thing that makes it
       easy to subscribe successfully and see nothing. */
    const txs = Array.isArray(j) ? j : (j as any)?.data?.txs;
    if (!Array.isArray(txs)) return;
    for (const tx of txs) {
      status.txs++;
      status.lastTx = Date.now();
      /* An order being PLACED, which is the one thing on this stream the TWAP watcher could not
         see for itself. Deduped on hash with everything else, since the stream doubles. */
      const placer = onTwap ? twapOrderUser(tx) : null;
      if (placer) {
        const h = typeof tx.hash === 'string' ? tx.hash : '';
        if (!h || !seen.has(h)) {
          if (h) seen.add(h);
          status.twaps++;
          onTwap!(placer);
        }
      }
      const usd = usdcMoved(tx?.action);
      if (!Number.isFinite(usd) || usd <= 0) continue;
      status.moves++;
      if (usd < DEPOSIT_USD) continue;
      const where = arrivalOf(tx);
      if (!where) continue;
      /* A deposit is only news when it lands on an account this install already calls a large
         trader. Everything else at this size is a relay moving money through itself. */
      const tracked = TRACKED_ONLY ? liqmapTracked() : null;
      if (tracked && tracked.size && !tracked.has(where.to)) { status.untracked++; continue; }
      const hash = typeof tx.hash === 'string' ? tx.hash : '';
      if (hash) {
        if (seen.has(hash)) { status.duplicates++; continue; }
        seen.add(hash);
        if (seen.size > SEEN_MAX) for (const h of seen) { seen.delete(h); if (seen.size <= SEEN_MAX * 0.75) break; }
      }
      status.published++;
      handler?.({
        ts: Number(tx.time) || Date.now(),
        coin: 'USDC',
        /* A deposit has no side. It carries one because every row in this feed does, and the
           client paints a deposit from its own kind rather than from this. */
        side: 'long',
        size: usd,
        usd,
        address: where.to,
        from: where.from,
        method: 'send',
        kind: 'deposit',
        price: 1,
        hash: typeof tx.hash === 'string' ? tx.hash : undefined,
      });
    }
  };
}

function schedule(): void {
  /* The stream is a nice-to-have, so it backs off politely and never retries in a tight loop. */
  retry = Math.min(retry + 1, 6);
  status.reconnects++;
  setTimeout(open, 2000 * retry).unref?.();
}

/* ------------------------------------------------------- the Arbitrum bridge */

const rpc = async (method: string, params: unknown[]): Promise<any> => {
  const res = await fetch(ARB_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(String(res.status));
  const j = await res.json() as { result?: unknown; error?: unknown };
  if (j.error) throw new Error(JSON.stringify(j.error));
  return j.result;
};

const topicAddress = (t: string): string => `0x${String(t).slice(-40).toLowerCase()}`;

/* WHEN IT HAPPENED, not when we noticed. A log names its block and a block names its second, so a
   deposit found on a thirty-second poll still gets the clock it actually crossed at. One extra
   call, and only for a log that has already cleared the size floor, which is a handful a day. */
const blockTimes = new Map<number, number>();
async function blockTime(block: number): Promise<number> {
  const held = blockTimes.get(block);
  if (held) return held;
  try {
    const b = await rpc('eth_getBlockByNumber', [`0x${block.toString(16)}`, false]) as { timestamp?: string };
    const ms = parseInt(String(b?.timestamp ?? ''), 16) * 1000;
    if (Number.isFinite(ms) && ms > 0) {
      blockTimes.set(block, ms);
      if (blockTimes.size > 200) for (const k of blockTimes.keys()) { blockTimes.delete(k); break; }
      return ms;
    }
  } catch { /* the poll time is a fair fallback for a thirty-second window */ }
  return Date.now();
}

async function pollBridge(): Promise<void> {
  try {
    status.bridgePolls++;
    const head = parseInt(String(await rpc('eth_blockNumber', [])), 16);
    if (!Number.isFinite(head)) return;
    /* The first poll after a start looks at the last minute only. A deposit from before this
       process was watching is not news, and the same rule keeps the sends honest. */
    const from = status.bridgeBlock ? Math.max(status.bridgeBlock + 1, head - BRIDGE_MAX_BLOCKS) : head - 240;
    if (from > head) return;
    const logs = await rpc('eth_getLogs', [{
      address: ARB_USDC,
      fromBlock: `0x${from.toString(16)}`,
      toBlock: `0x${head.toString(16)}`,
      /* from is left open; only the destination is pinned, so the node returns transfers INTO the
         bridge and nothing else. */
      topics: [TRANSFER_TOPIC, null, `0x000000000000000000000000${HL_BRIDGE.slice(2)}`],
    }]) as Array<Record<string, any>>;
    status.bridgeBlock = head;
    if (!Array.isArray(logs)) return;
    for (const log of logs) {
      status.bridgeLogs++;
      const usd = parseInt(String(log.data), 16) / ARB_USDC_DECIMALS;
      if (!Number.isFinite(usd) || usd < DEPOSIT_USD) continue;
      const who = topicAddress(String(log.topics?.[1] ?? ''));
      if (!/^0x[0-9a-f]{40}$/.test(who)) continue;
      const tracked = TRACKED_ONLY ? liqmapTracked() : null;
      if (tracked && tracked.size && !tracked.has(who)) { status.untracked++; continue; }
      const hash = String(log.transactionHash ?? '');
      if (hash) {
        if (seen.has(hash)) { status.duplicates++; continue; }
        seen.add(hash);
      }
      status.bridgePublished++;
      handler?.({
        ts: await blockTime(parseInt(String(log.blockNumber), 16)),
        coin: 'USDC',
        side: 'long',
        size: usd,
        usd,
        /* The depositor's Arbitrum address IS the Hyperliquid account - checked against two of the
           reference channel's own bridge rows. */
        address: who,
        from: '',
        method: 'bridge',
        kind: 'deposit',
        price: 1,
        hash,
      });
    }
  } catch {
    /* A public node refusing a range, or being slow, is not a reason to lose the other half of
       this feed. The next poll picks up from the same block. */
    status.bridgeErrors++;
  }
}

/** Start watching. Safe to call more than once. */
export function startHlChain(onDeposit: Handler, onTwapOrder?: TwapHandler): void {
  if (handler) return;
  handler = onDeposit;
  onTwap = onTwapOrder ?? null;
  open();
  void pollBridge();
  setInterval(() => void pollBridge(), BRIDGE_POLL_MS).unref?.();
}
