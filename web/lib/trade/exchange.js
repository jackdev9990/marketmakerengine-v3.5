/* PLACING, CANCELLING AND SIZING - every Hyperliquid action this site can take.
 *
 * All of it is signed by the AGENT key (agent.js), never by the master wallet, so after one
 * approval a person trades without a wallet popup per order. The signing itself is the vendored
 * SDK's: msgpack action hash, EIP-712 envelope, HL's own domain. We supply the numbers.
 *
 * Rules carried over from HyperDiscipline's audited routing tier, each of which is here because
 * the alternative costs money rather than correctness points:
 *
 *   MARKET IS AN IOC LIMIT. Hyperliquid has no market order on this path. A market buy is an
 *   immediate-or-cancel limit priced through the book by a slippage budget. Round that price the
 *   WRONG way and the order does not cross, so the price rounds `up` for a buy and `down` for a
 *   sell, always.
 *
 *   REDUCE-ONLY SIZE ROUNDS DOWN. A close that rounds up by one lot is not a close, it is a new
 *   position on the other side.
 *
 *   NEVER AUTO-RETRY A SUBMIT. A lost response is not a failed order: the exchange may have
 *   accepted it and the reply died on the way back, which is exactly what a backgrounded phone
 *   does. A blind retry doubles the position. Every order carries a caller-owned `cloid`, so the
 *   caller can look the intent up by id and decide - which is what the panel does.
 *
 *   ASSET INDEX FROM LIVE META, never a table in this file. Indices move when listings change.
 */
import { hl } from './sdk.js';
import { isTestnet } from './env.js';
import { assertAllowed } from './gate.js';
import { normalizePrice, normalizeSize, sizeFromUsd } from './format.js';

/* A market order crosses the book by this much when we have to synthesise the price from the
   mid. Wide enough to fill through a normal book, narrow enough that a broken one is refused
   rather than paid for. Callers with a real book in front of them pass their own. */
const DEFAULT_SLIPPAGE = 0.05;

export class OrderSubmitError extends Error {
  constructor(message, cloid) {
    super(message || 'order submit failed');
    this.name = 'OrderSubmitError';
    this.cloid = cloid;
  }
}

/* Transports are cheap and stateless, but the network can change under us when somebody flips
   testnet, so they are keyed by that and nothing else. */
let clients = null;
async function makeClients(agentAccount) {
  const { ExchangeClient, HttpTransport, InfoClient } = await hl();
  const testnet = isTestnet();
  if (!clients || clients.testnet !== testnet || clients.account !== agentAccount) {
    const transport = new HttpTransport({ isTestnet: testnet });
    clients = {
      testnet,
      account: agentAccount,
      info: new InfoClient({ transport }),
      exch: agentAccount ? new ExchangeClient({ transport, wallet: agentAccount }) : null,
    };
  }
  return clients;
}

/* ------------------------------------------------------------------------ meta
 * The universe, cached for five minutes per network. Hyperliquid lists and delists, so this is
 * not a constant - but it is also not something to fetch twice inside one order, which is what
 * an uncached read costs when the ticket validates and then sends. */
const META_TTL = 5 * 60 * 1000;
let metaCache = null; // { at, testnet, universe }

export async function loadMeta({ fresh = false } = {}) {
  const testnet = isTestnet();
  if (!fresh && metaCache && metaCache.testnet === testnet && Date.now() - metaCache.at < META_TTL) {
    return metaCache.universe;
  }
  const { info } = await makeClients(null);
  const meta = await info.meta();
  metaCache = { at: Date.now(), testnet, universe: meta?.universe ?? [] };
  return metaCache.universe;
}

/**
 * Coin -> { assetIndex, szDecimals, maxLeverage }. Module-internal callers pass the cached
 * universe; the panel uses `assetInfo` to know how to render before anybody presses anything.
 */
export async function assetInfo(coin) {
  if (!coin) throw new Error('exchange: which coin?');
  const universe = await loadMeta();
  const idx = universe.findIndex((u) => u?.name === coin);
  if (idx < 0) throw new Error(`exchange: Hyperliquid does not list a perp called "${coin}"`);
  const a = universe[idx];
  if (a?.isDelisted) throw new Error(`exchange: Hyperliquid has delisted "${coin}"`);
  return {
    assetIndex: idx,
    szDecimals: a?.szDecimals ?? 0,
    maxLeverage: a?.maxLeverage ?? 1,
    onlyIsolated: !!a?.onlyIsolated,
  };
}

/** Every coin Hyperliquid will take an order for, for the panel's own "is this tradable" check. */
export async function tradableCoins() {
  const universe = await loadMeta();
  return universe.filter((u) => u && !u.isDelisted).map((u) => u.name);
}

/**
 * Every agent this account has approved, straight from the exchange. webData2 reports the most
 * recent one, which is the usual case and not all of them: a person who trades this site on a
 * laptop and a phone has two, and the phone must not be told its own key was never approved
 * because the laptop's is the newer record.
 */
export async function listAgents(user) {
  if (!user) return [];
  const { info } = await makeClients(null);
  try {
    const rows = await info.extraAgents({ user });
    return (rows || []).map((a) => ({
      address: String(a.address || '').toLowerCase(),
      name: a.name || '',
      validUntil: Number(a.validUntil) || 0,
    }));
  } catch {
    /* Not knowing is not the same as none - the caller falls back to webData2's single record. */
    return null;
  }
}

async function midFor(coin) {
  const { info } = await makeClients(null);
  const mids = await info.allMids();
  const mid = Number(mids?.[coin]);
  if (!Number.isFinite(mid) || mid <= 0) throw new Error(`exchange: no live price for "${coin}"`);
  return mid;
}

async function submit(exch, action) {
  try {
    return await exch.order(action);
  } catch (err) {
    throw new OrderSubmitError(err?.message, action?.orders?.[0]?.c);
  }
}

/* A reduce-only trigger that closes the entry. The close side is the opposite one; isMarket so a
   stop always exits rather than resting; the price is slippage-protected on the close side so the
   triggered order still crosses. reduce-only caps it at the live position, so a partially filled
   entry cannot leave an oversized close behind. */
function triggerOrder({ assetIndex, entryIsBuy, coinSize, triggerPx, kind, szDecimals, slippage }) {
  const human = kind === 'tp' ? 'take profit' : 'stop loss';
  const tPx = normalizePrice(triggerPx, szDecimals);
  if (tPx == null) throw new Error(`exchange: that ${human} price is not a price`);
  const closeIsBuy = !entryIsBuy;
  const px = normalizePrice(tPx * (closeIsBuy ? 1 + slippage : 1 - slippage), szDecimals, closeIsBuy ? 'up' : 'down');
  if (px == null) throw new Error(`exchange: could not price the ${human} close`);
  return {
    a: assetIndex,
    b: closeIsBuy,
    p: String(px),
    s: String(coinSize),
    r: true,
    t: { trigger: { isMarket: true, triggerPx: String(tPx), tpsl: kind } },
  };
}

/* Brackets ride with an OPENING order only. A reduce-only close does not get its own stop. */
function withBrackets(entry, { reduceOnly, tpPx, slPx, assetIndex, entryIsBuy, coinSize, szDecimals, slippage }) {
  const orders = [entry];
  if (!reduceOnly) {
    if (tpPx != null) orders.push(triggerOrder({ assetIndex, entryIsBuy, coinSize, triggerPx: tpPx, kind: 'tp', szDecimals, slippage }));
    if (slPx != null) orders.push(triggerOrder({ assetIndex, entryIsBuy, coinSize, triggerPx: slPx, kind: 'sl', szDecimals, slippage }));
  }
  return { orders, grouping: orders.length > 1 ? 'normalTpsl' : 'na' };
}

/**
 * MARKET: an IOC limit priced through the book.
 *
 * `size` is coin units and wins if given; otherwise `sizeUsd` is converted at the crossing price
 * and rounds DOWN, so the notional that reaches the exchange is never more than the one that was
 * checked against the balance.
 */
export async function placeMarketOrder({
  agentAccount, coin, isBuy, sizeUsd, size,
  slippage = DEFAULT_SLIPPAGE, reduceOnly = false, tpPx = null, slPx = null, cloid,
} = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  if (!cloid) throw new Error('exchange: an order needs a client id');
  const { exch } = await makeClients(agentAccount);
  const { assetIndex, szDecimals } = await assetInfo(coin);

  const mid = await midFor(coin);
  const px = normalizePrice(mid * (isBuy ? 1 + slippage : 1 - slippage), szDecimals, isBuy ? 'up' : 'down');
  if (px == null) throw new Error('exchange: could not compute a marketable price');

  const coinSize = size != null
    ? normalizeSize(size, szDecimals, reduceOnly ? 'down' : 'nearest')
    : sizeFromUsd(sizeUsd, px, szDecimals, 'down');
  if (coinSize == null || coinSize <= 0) throw new Error('exchange: that size rounds to zero at this price');

  const entry = { a: assetIndex, b: !!isBuy, p: String(px), s: String(coinSize), r: !!reduceOnly, t: { limit: { tif: 'Ioc' } }, c: cloid };
  return submit(exch, withBrackets(entry, { reduceOnly, tpPx, slPx, assetIndex, entryIsBuy: isBuy, coinSize, szDecimals, slippage }));
}

/**
 * LIMIT. `tif` is Gtc by default; Alo is post-only, which the exchange rejects rather than fills
 * if it would cross - the maker-fee path, and the one an order-flow trader actually wants.
 */
export async function placeLimitOrder({
  agentAccount, coin, isBuy, limitPx, size, sizeUsd,
  tif = 'Gtc', reduceOnly = false, tpPx = null, slPx = null, cloid,
} = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  if (!cloid) throw new Error('exchange: an order needs a client id');
  const { exch } = await makeClients(agentAccount);
  const { assetIndex, szDecimals } = await assetInfo(coin);

  const px = normalizePrice(limitPx, szDecimals);
  if (px == null) throw new Error('exchange: that limit price is not a price');

  const coinSize = size != null
    ? normalizeSize(size, szDecimals, reduceOnly ? 'down' : 'nearest')
    : sizeFromUsd(sizeUsd, px, szDecimals, 'down');
  if (coinSize == null || coinSize <= 0) throw new Error('exchange: that size rounds to zero at this price');

  const entry = { a: assetIndex, b: !!isBuy, p: String(px), s: String(coinSize), r: !!reduceOnly, t: { limit: { tif } }, c: cloid };
  return submit(exch, withBrackets(entry, { reduceOnly, tpPx, slPx, assetIndex, entryIsBuy: isBuy, coinSize, szDecimals, slippage: DEFAULT_SLIPPAGE }));
}

/**
 * MOVE a resting order to a new price, which is what dragging its line on the chart does.
 *
 * Hyperliquid has a modify action, and it is the right one rather than cancel-then-place: a cancel
 * followed by a place has a window in between where the order does not exist, and on a fast tape
 * that window is where the fill you were waiting for happens to somebody else. Modify keeps the
 * order alive, and the exchange either moves it or refuses.
 *
 * Everything except the price is carried over from the order as it stands, because a drag on a
 * chart says one thing - "not there, HERE" - and must not quietly change the size or the flags.
 */
export async function modifyOrder({ agentAccount, coin, order, limitPx } = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  if (!order?.oid) throw new Error('exchange: which order?');
  const { exch } = await makeClients(agentAccount);
  const { assetIndex, szDecimals } = await assetInfo(coin);
  const px = normalizePrice(limitPx, szDecimals);
  if (px == null) throw new Error('exchange: that is not a price');
  const sz = normalizeSize(order.sz, szDecimals, order.reduceOnly ? 'down' : 'nearest');
  if (sz == null || sz <= 0) throw new Error('exchange: that order has no size left to move');

  /* A TRIGGER MOVES ITS TRIGGER, a limit moves its limit. They are different fields on the same
     action, and sending the wrong one is how a stop ends up as a resting limit at the stop price -
     which does not protect anything. */
  const t = order.isTrigger
    ? {
      trigger: {
        isMarket: true,
        triggerPx: String(px),
        tpsl: /tp|take/i.test(order.orderType || '') ? 'tp' : 'sl',
      },
    }
    : { limit: { tif: 'Gtc' } };

  return exch.modify({
    oid: Number(order.oid),
    order: {
      a: assetIndex,
      b: order.side === 'buy',
      /* A trigger's `p` is its own slippage-protected close price, not the trigger level. */
      p: String(order.isTrigger
        ? normalizePrice(px * (order.side === 'buy' ? 1 + DEFAULT_SLIPPAGE : 1 - DEFAULT_SLIPPAGE), szDecimals, order.side === 'buy' ? 'up' : 'down')
        : px),
      s: String(sz),
      r: !!order.reduceOnly,
      t,
    },
  });
}

/** Cancel one resting order by exchange order id. */
export async function cancelOrder({ agentAccount, coin, oid } = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  if (oid == null) throw new Error('exchange: which order?');
  const { exch } = await makeClients(agentAccount);
  const { assetIndex } = await assetInfo(coin);
  return exch.cancel({ cancels: [{ a: assetIndex, o: Number(oid) }] });
}

/**
 * Cancel a batch in ONE signed action. A loop of single cancels is several signatures, several
 * round trips and a window in which half of them are gone and half are not.
 */
export async function cancelOrders({ agentAccount, orders } = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  const list = (orders || []).filter((o) => o && o.oid != null);
  if (!list.length) return { status: 'ok', response: { data: { statuses: [] } } };
  const { exch } = await makeClients(agentAccount);
  const cancels = [];
  for (const o of list) {
    const { assetIndex } = await assetInfo(o.coin);
    cancels.push({ a: assetIndex, o: Number(o.oid) });
  }
  return exch.cancel({ cancels });
}

/**
 * Close a position at market: a reduce-only IOC for the size that is actually open. `size` is the
 * live position size in coin units, from the account feed, and a fraction closes part of it.
 */
export async function closePosition({ agentAccount, coin, positionSize, fraction = 1, cloid, slippage = DEFAULT_SLIPPAGE } = {}) {
  const sz = Number(positionSize);
  if (!Number.isFinite(sz) || sz === 0) throw new Error('exchange: there is no position to close');
  const { szDecimals } = await assetInfo(coin);
  const part = normalizeSize(Math.abs(sz) * Math.min(1, Math.max(0, fraction)), szDecimals, 'down');
  if (part == null || part <= 0) throw new Error('exchange: that fraction of the position rounds to zero');
  return placeMarketOrder({
    agentAccount,
    coin,
    isBuy: sz < 0,          // a short closes by buying
    size: part,
    reduceOnly: true,
    slippage,
    cloid,
  });
}

/** Leverage for a coin. Cross by default; isolated when the panel says so. */
export async function setLeverage({ agentAccount, coin, leverage, isCross = true } = {}) {
  await assertAllowed();
  if (!agentAccount) throw new Error('exchange: no agent key - enable trading first');
  const lev = Math.floor(Number(leverage));
  if (!Number.isFinite(lev) || lev < 1) throw new Error('exchange: leverage starts at 1');
  const { exch } = await makeClients(agentAccount);
  const { assetIndex } = await assetInfo(coin);
  return exch.updateLeverage({ asset: assetIndex, isCross: !!isCross, leverage: lev });
}

/* --------------------------------------------------------------------- approval
 * The ONE master-wallet signature in the whole product.
 *
 * It is Hyperliquid's own approveAgent action - EIP-712 under HL's domain, not ours, because a
 * signature under our domain would authorise precisely nothing on the exchange. The SDK builds
 * and posts it; we supply the agent address and a name.
 *
 * The name carries `valid_until <ms>`, which Hyperliquid parses: the authorisation expires by
 * itself. Thirty days, so a device left behind in a drawer stops being able to trade without
 * anybody having to remember to revoke it. */
const AGENT_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000;

export async function approveAgent({ agentAddress, signer, label } = {}) {
  /* Live check, not the cached one: this is the moment authority is handed over. */
  await assertAllowed({ fresh: true });
  if (!agentAddress) throw new Error('exchange: no agent address to approve');
  if (!signer) throw new Error('exchange: the master wallet has to sign this');

  const { ExchangeClient, HttpTransport } = await hl();
  const validUntil = Date.now() + AGENT_VALIDITY_MS;
  /* Hyperliquid caps a named agent at 16 characters including the suffix it parses, so the human
     part stays tiny. */
  const agentName = `${(label || 'LC').slice(0, 6)} valid_until ${validUntil}`;

  const client = new ExchangeClient({ transport: new HttpTransport({ isTestnet: isTestnet() }), wallet: signer });
  const res = await client.approveAgent({ agentAddress, agentName });
  return { ...res, agentAddress, agentName, validUntil };
}
