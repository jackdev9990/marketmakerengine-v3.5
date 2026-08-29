/* PAPER TRADING. A real account, with no money in it.
 *
 * The same ticket, the same ledger, the same lines on the chart - filled against the live tape
 * this site already streams, with a balance that lives in this browser. No wallet, no signature,
 * no exchange account, nothing to deposit. It is the mode somebody uses to learn what the order
 * flow tools are telling them before any of it costs anything.
 *
 * WHAT IT MODELS HONESTLY
 *   - Fills against the price the CHART is actually printing, not a delayed quote. A market order
 *     crosses now; a limit order rests until the tape trades through it; a stop triggers when the
 *     price reaches it. That is the same tape the footprint is built from, so a fill lands where
 *     the cluster says it landed.
 *   - Maker and taker fees at Hyperliquid's own rates, because a strategy that is profitable
 *     before fees and not after is the single most common thing paper trading hides.
 *   - Average entry, realised and unrealised profit, margin, return on equity, and a liquidation
 *     price computed from the leverage and the maintenance margin - which is enforced. A paper
 *     account that cannot be liquidated teaches the wrong lesson about leverage.
 *
 * WHAT IT DOES NOT MODEL, stated rather than implied, because a simulator that oversells itself
 * is worse than none:
 *   - QUEUE POSITION. A resting limit order fills the moment the tape trades at its price. In the
 *     real book you are behind everyone who was already there, so a real limit order at a level
 *     the price only touches often does NOT fill. This is the optimistic direction, and it is the
 *     one to remember when a paper strategy stops working live.
 *   - MARKET IMPACT. Size does not move the price here.
 *   - FUNDING. Perpetual funding is not charged, so a position held for days reads better here
 *     than it would on the exchange.
 *
 * The whole account is one object in localStorage. Resetting it is a button, not a migration.
 */
const KEY = 'orderflow.trade.paper.v2';

/* Hyperliquid's own fee tier for an ordinary account. Cheap to model, and the difference between
   a strategy that works and one that does not is often exactly this. */
const TAKER_FEE = 0.00045;
const MAKER_FEE = 0.00015;

const START_BALANCE = 10_000;

/* Maintenance margin is half the initial margin at the asset's maximum leverage, which is
   Hyperliquid's rule. It sets where the liquidation price sits. */
const maintenanceFraction = (maxLeverage) => 1 / (2 * Math.max(1, Number(maxLeverage) || 1));

const now = () => Date.now();
const clone = (v) => JSON.parse(JSON.stringify(v));

function blank() {
  return {
    balance: START_BALANCE,
    positions: {},   // coin -> { szi, entryPx, leverage, isCross, maxLeverage, openedAt }
    orders: [],      // resting
    fills: [],       // newest first
    nextOid: 1,
    startedAt: now(),
  };
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw.balance === 'number' && raw.positions && Array.isArray(raw.orders)) return raw;
  } catch { /* corrupt or absent - a fresh account is the right answer either way */ }
  return blank();
}

/**
 * The paper broker. One per panel; the store behind it is shared, so two charts on one screen
 * trade the same account - which is what a person means by "my paper account".
 */
export function createPaper() {
  let book = load();
  const watchers = new Set();
  /* Live prices: the chart's own last print for the coin on screen, and the exchange's marks for
     everything else. Written in by the panel rather than fetched here, so this module opens no
     connection of its own. */
  const marks = {};
  const meta = {};        // coin -> { szDecimals, maxLeverage }
  let state = null;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* session only */ } };

  /* --------------------------------------------------------------- accounting */

  const markOf = (coin) => Number(marks[coin]);

  function positionView(coin) {
    const p = book.positions[coin];
    if (!p || !p.szi) return null;
    const mark = markOf(coin);
    const px = Number.isFinite(mark) && mark > 0 ? mark : p.entryPx;
    const notional = Math.abs(p.szi) * px;
    const unrealizedPnl = (px - p.entryPx) * p.szi;
    const marginUsed = (Math.abs(p.szi) * p.entryPx) / p.leverage;
    const mmf = maintenanceFraction(p.maxLeverage);
    /* Isolated-style liquidation, which is the formula a trader recognises: the price at which the
       loss has eaten the margin down to the maintenance floor. */
    const liq = p.szi > 0
      ? p.entryPx * (1 - 1 / p.leverage + mmf)
      : p.entryPx * (1 + 1 / p.leverage - mmf);
    return {
      coin,
      szi: p.szi,
      entryPx: p.entryPx,
      positionValue: notional,
      unrealizedPnl,
      roe: marginUsed > 0 ? (unrealizedPnl / marginUsed) * 100 : 0,
      liquidationPx: liq > 0 ? liq : null,
      marginUsed,
      leverage: { type: p.isCross ? 'cross' : 'isolated', value: p.leverage },
      funding: 0,
      openedAt: p.openedAt || 0,
    };
  }

  function rebuild() {
    const positions = Object.keys(book.positions)
      .map(positionView)
      .filter(Boolean);
    const unrealised = positions.reduce((a, p) => a + p.unrealizedPnl, 0);
    const marginUsed = positions.reduce((a, p) => a + p.marginUsed, 0);
    const equity = book.balance + unrealised;
    state = {
      address: 'paper',
      paper: true,
      connected: true,
      ready: true,
      error: null,
      equity,
      /* Free collateral, never negative on the display: a number below zero here means the account
         is already past liquidation, which the sweep below handles. */
      withdrawable: Math.max(0, equity - marginUsed),
      marginUsed,
      positions,
      openOrders: book.orders.map((o) => ({ ...o })),
      fills: book.fills.slice(0, 200),
      marks: { ...marks },
      agent: { address: 'paper', validUntil: null },
      startedAt: book.startedAt,
      startBalance: START_BALANCE,
    };
    return state;
  }

  const emit = () => { for (const fn of watchers) { try { fn(state); } catch { /* one bad renderer must not stop the account */ } } };

  function commit() {
    rebuild();
    save();
    emit();
  }

  /* ------------------------------------------------------------------ fills */

  function recordFill({ coin, side, px, sz, closedPnl, fee, dir, oid }) {
    book.fills.unshift({
      coin, side, px, sz, time: now(), closedPnl, fee, dir, oid,
      hash: `paper-${oid}-${now()}`,
      snapshot: false,
    });
    if (book.fills.length > 400) book.fills.length = 400;
  }

  /**
   * Apply a fill to the position book. Returns the realised profit, fees already deducted from
   * the balance separately by the caller.
   *
   * The three cases are the whole of position accounting and each is a different sentence:
   * ADDING moves the average entry; REDUCING realises profit at the old entry and leaves it
   * alone; FLIPPING is a reduce to zero followed by an open on the other side, and the realised
   * part must be computed before the new entry exists.
   */
  function applyFill(coin, signedSz, px, { leverage, isCross, maxLeverage }) {
    const p = book.positions[coin] || { szi: 0, entryPx: px, leverage, isCross, maxLeverage, openedAt: now() };
    let realised = 0;

    if (p.szi === 0 || Math.sign(p.szi) === Math.sign(signedSz)) {
      /* Opening or adding: the entry becomes the size-weighted average. */
      const total = p.szi + signedSz;
      p.entryPx = total === 0 ? px : (p.entryPx * Math.abs(p.szi) + px * Math.abs(signedSz)) / Math.abs(total);
      p.szi = total;
    } else {
      const closing = Math.min(Math.abs(signedSz), Math.abs(p.szi));
      realised = (px - p.entryPx) * closing * Math.sign(p.szi);
      const remainder = Math.abs(signedSz) - closing;
      p.szi += signedSz;
      if (Math.abs(p.szi) < 1e-12) p.szi = 0;
      if (remainder > 1e-12) {
        /* Flipped through zero: what is left is a brand new position at this price. */
        p.entryPx = px;
        p.openedAt = now();
      }
    }

    p.leverage = leverage ?? p.leverage;
    p.isCross = isCross ?? p.isCross;
    p.maxLeverage = maxLeverage ?? p.maxLeverage;
    if (p.szi === 0) delete book.positions[coin];
    else book.positions[coin] = p;
    return realised;
  }

  function fill({ coin, isBuy, sz, px, taker, reduceOnly, oid, dirHint }) {
    const info = meta[coin] || {};
    const prev = book.positions[coin];
    const signed = (isBuy ? 1 : -1) * sz;
    const lev = prev?.leverage ?? info.lastLeverage ?? 3;
    const realised = applyFill(coin, signed, px, {
      leverage: lev,
      isCross: prev?.isCross ?? info.lastCross ?? true,
      maxLeverage: info.maxLeverage ?? 20,
    });
    const fee = sz * px * (taker ? TAKER_FEE : MAKER_FEE);
    book.balance += realised - fee;
    const dir = dirHint || (reduceOnly || (prev && Math.sign(prev.szi) !== Math.sign(signed))
      ? (isBuy ? 'Close Short' : 'Close Long')
      : (isBuy ? 'Open Long' : 'Open Short'));
    recordFill({ coin, side: isBuy ? 'buy' : 'sell', px, sz, closedPnl: realised, fee, dir, oid });
    return { realised, fee };
  }

  /* ------------------------------------------------------------- the sweep
   * Every price update walks the resting orders and the open positions: what should have filled,
   * and what should have been liquidated. This is where a paper account earns the word "real". */

  function sweep() {
    let changed = false;

    for (const o of [...book.orders]) {
      const px = markOf(o.coin);
      if (!Number.isFinite(px) || px <= 0) continue;

      if (o.isTrigger) {
        /* A stop triggers when the price REACHES it, from either side, and then exits at market. */
        const hit = o.side === 'buy' ? px >= o.triggerPx : px <= o.triggerPx;
        if (!hit) continue;
        const pos = book.positions[o.coin];
        if (!pos || pos.szi === 0) { drop(o); changed = true; continue; }
        const sz = Math.min(o.sz, Math.abs(pos.szi));
        drop(o);
        if (sz > 0) fill({ coin: o.coin, isBuy: o.side === 'buy', sz, px, taker: true, reduceOnly: true, oid: o.oid });
        changed = true;
        continue;
      }

      /* A resting limit fills when the tape trades through it. Optimistic - see the header. */
      const hit = o.side === 'buy' ? px <= o.limitPx : px >= o.limitPx;
      if (!hit) continue;
      drop(o);
      fill({ coin: o.coin, isBuy: o.side === 'buy', sz: o.sz, px: o.limitPx, taker: false, reduceOnly: o.reduceOnly, oid: o.oid });
      changed = true;
    }

    /* Liquidation. Checked after the fills, because a fill is what usually causes one. */
    for (const coin of Object.keys(book.positions)) {
      const view = positionView(coin);
      if (!view?.liquidationPx) continue;
      const px = markOf(coin);
      if (!Number.isFinite(px) || px <= 0) continue;
      const gone = view.szi > 0 ? px <= view.liquidationPx : px >= view.liquidationPx;
      if (!gone) continue;
      const pos = book.positions[coin];
      fill({
        coin, isBuy: pos.szi < 0, sz: Math.abs(pos.szi), px: view.liquidationPx,
        taker: true, reduceOnly: true, oid: 0, dirHint: 'Liquidated',
      });
      /* Cancel what is left resting in that market - the position it belonged to is gone. */
      for (const o of book.orders.filter((x) => x.coin === coin && x.reduceOnly)) drop(o);
      changed = true;
    }

    if (changed) commit();
    return changed;
  }

  const drop = (o) => { book.orders = book.orders.filter((x) => x.oid !== o.oid); };

  /* -------------------------------------------------------------- the inputs */

  /** The panel pushes prices in: the chart's own last print, and the exchange's marks. */
  function setPrices(next) {
    let touched = false;
    for (const [coin, px] of Object.entries(next || {})) {
      const n = Number(px);
      if (!Number.isFinite(n) || n <= 0) continue;
      if (marks[coin] === n) continue;
      marks[coin] = n;
      touched = true;
    }
    if (!touched) return;
    if (!sweep()) commit();
  }

  /** And what it knows about the asset, so sizes round and liquidation prices are right. */
  function setMeta(coin, info) {
    if (!coin || !info) return;
    meta[coin] = { szDecimals: info.szDecimals, maxLeverage: info.maxLeverage };
    const p = book.positions[coin];
    if (p && info.maxLeverage) p.maxLeverage = info.maxLeverage;
  }

  /* ------------------------------------------------------------- the broker */

  function priceFor(coin) {
    const px = markOf(coin);
    if (!Number.isFinite(px) || px <= 0) throw new Error('paper: no live price for this market yet');
    return px;
  }

  function sizeOf({ coin, size, sizeUsd, px }) {
    const dp = meta[coin]?.szDecimals ?? 4;
    const raw = size != null ? Number(size) : Number(sizeUsd) / px;
    const f = 10 ** dp;
    const sz = Math.floor(raw * f) / f;
    if (!Number.isFinite(sz) || sz <= 0) throw new Error('paper: that size rounds to zero');
    return sz;
  }

  function attachBrackets({ coin, isBuy, sz, tpPx, slPx }) {
    /* Brackets are reduce-only stops on the opposite side, exactly as the live path builds them. */
    for (const [px, kind] of [[tpPx, 'Take Profit Market'], [slPx, 'Stop Market']]) {
      if (px == null) continue;
      book.orders.push({
        oid: book.nextOid++,
        coin,
        side: isBuy ? 'sell' : 'buy',
        sz,
        origSz: sz,
        limitPx: 0,
        triggerPx: Number(px),
        orderType: kind,
        reduceOnly: true,
        isTrigger: true,
        isPositionTpsl: true,
        timestamp: now(),
        cloid: null,
      });
    }
  }

  const broker = {
    paper: true,

    subscribe(fn) {
      watchers.add(fn);
      try { fn(state || rebuild()); } catch { /* as above */ }
      return () => watchers.delete(fn);
    },

    get state() { return state || rebuild(); },

    setPrices,
    setMeta,

    async assetInfo(coin) {
      return meta[coin] || { szDecimals: 4, maxLeverage: 20, onlyIsolated: false, assetIndex: -1 };
    },

    async placeMarket({ coin, isBuy, size, sizeUsd, reduceOnly, tpPx, slPx }) {
      const px = priceFor(coin);
      const sz = sizeOf({ coin, size, sizeUsd, px });
      const oid = book.nextOid++;
      if (reduceOnly) {
        const pos = book.positions[coin];
        if (!pos) throw new Error('paper: there is no position to reduce');
        const capped = Math.min(sz, Math.abs(pos.szi));
        fill({ coin, isBuy, sz: capped, px, taker: true, reduceOnly: true, oid });
      } else {
        fill({ coin, isBuy, sz, px, taker: true, reduceOnly: false, oid });
        attachBrackets({ coin, isBuy, sz, tpPx, slPx });
      }
      commit();
      return { status: 'ok', response: { data: { statuses: [{ filled: { totalSz: String(sz), avgPx: String(px), oid } }] } } };
    },

    async placeLimit({ coin, isBuy, limitPx, size, sizeUsd, tif, reduceOnly, tpPx, slPx }) {
      const px = Number(limitPx);
      if (!Number.isFinite(px) || px <= 0) throw new Error('paper: that limit price is not a price');
      const sz = sizeOf({ coin, size, sizeUsd, px });
      const live = markOf(coin);
      const oid = book.nextOid++;
      /* Already through the market: it crosses now, and it pays the taker fee for doing so -
         unless it was posted "add liquidity only", which the exchange would reject instead. */
      const crosses = Number.isFinite(live) && (isBuy ? live <= px : live >= px);
      if (crosses) {
        if (tif === 'Alo') throw new Error('paper: a post-only order would have crossed, so it was rejected');
        fill({ coin, isBuy, sz, px: live, taker: true, reduceOnly, oid });
        if (!reduceOnly) attachBrackets({ coin, isBuy, sz, tpPx, slPx });
        commit();
        return { status: 'ok', response: { data: { statuses: [{ filled: { totalSz: String(sz), avgPx: String(live), oid } }] } } };
      }
      book.orders.push({
        oid, coin, side: isBuy ? 'buy' : 'sell', sz, origSz: sz,
        limitPx: px, triggerPx: null, orderType: 'Limit',
        reduceOnly: !!reduceOnly, isTrigger: false, isPositionTpsl: false,
        timestamp: now(), cloid: null,
      });
      if (!reduceOnly) attachBrackets({ coin, isBuy, sz, tpPx, slPx });
      commit();
      return { status: 'ok', response: { data: { statuses: [{ resting: { oid } }] } } };
    },

    /** Move a resting order. Same contract as the live path: only the price changes. */
    async modify({ coin, order, limitPx }) {
      const px = Number(limitPx);
      if (!Number.isFinite(px) || px <= 0) throw new Error('paper: that is not a price');
      const o = book.orders.find((x) => x.oid === Number(order?.oid));
      if (!o) throw new Error('paper: that order is no longer resting');
      if (o.isTrigger) o.triggerPx = px; else o.limitPx = px;
      o.timestamp = now();
      /* The sweep runs immediately, because a limit dragged THROUGH the market should fill now
         rather than on the next tick - which is what the exchange would do with it. */
      if (!sweep()) commit();
      return { status: 'ok', response: { data: { statuses: [{ resting: { oid: o.oid } }] } } };
    },

    async cancel({ oid }) {
      book.orders = book.orders.filter((o) => o.oid !== Number(oid));
      commit();
      return { status: 'ok', response: { data: { statuses: ['success'] } } };
    },

    async cancelMany({ orders }) {
      const ids = new Set((orders || []).map((o) => Number(o.oid)));
      book.orders = book.orders.filter((o) => !ids.has(o.oid));
      commit();
      return { status: 'ok', response: { data: { statuses: [] } } };
    },

    async close({ coin, fraction = 1 }) {
      const pos = book.positions[coin];
      if (!pos || !pos.szi) throw new Error('paper: there is no position to close');
      const px = priceFor(coin);
      const dp = meta[coin]?.szDecimals ?? 4;
      const f = 10 ** dp;
      const sz = Math.floor(Math.abs(pos.szi) * Math.min(1, Math.max(0, fraction)) * f) / f;
      if (sz <= 0) throw new Error('paper: that fraction of the position rounds to zero');
      fill({ coin, isBuy: pos.szi < 0, sz, px, taker: true, reduceOnly: true, oid: book.nextOid++ });
      if (!book.positions[coin]) {
        for (const o of book.orders.filter((x) => x.coin === coin && x.reduceOnly)) drop(o);
      }
      commit();
      return { status: 'ok', response: { data: { statuses: [{ filled: { totalSz: String(sz), avgPx: String(px) } }] } } };
    },

    async setLeverage({ coin, leverage, isCross }) {
      const lev = Math.max(1, Math.floor(Number(leverage) || 1));
      const p = book.positions[coin];
      if (p) { p.leverage = lev; p.isCross = !!isCross; }
      /* Remembered for the NEXT position in this market too, which is what the control implies:
         leverage is a property of the market on the exchange, not of one order. */
      meta[coin] = { ...(meta[coin] || {}), lastLeverage: lev, lastCross: !!isCross };
      commit();
      return { status: 'ok' };
    },

    /** Wipe the account back to its starting balance. */
    reset() {
      book = blank();
      commit();
    },

    /** What the account has done since it started - the only number a paper trader cares about. */
    summary() {
      const s = broker.state;
      return {
        equity: s.equity,
        pnl: s.equity - START_BALANCE,
        pnlPct: ((s.equity - START_BALANCE) / START_BALANCE) * 100,
        trades: book.fills.length,
        startedAt: book.startedAt,
      };
    },

    destroy() { watchers.clear(); },
  };

  rebuild();
  return broker;
}

export const PAPER_START_BALANCE = START_BALANCE;
