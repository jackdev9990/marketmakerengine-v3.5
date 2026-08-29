/* THE ACCOUNT, LIVE. Equity, positions, resting orders, fills - one socket, one state object.
 *
 * Hyperliquid publishes `webData2`, which is the feed its own front end runs on: the whole
 * clearinghouse state for one address, the open orders in the shape a UI wants them, the asset
 * contexts with mark prices, and - the part that matters here - the currently approved agent and
 * when it expires. So the panel does not poll five endpoints and stitch them together; it
 * subscribes once and re-renders when the exchange says something changed.
 *
 * `userFills` is the second subscription, because webData2 does not carry a fill history and a
 * trader watching order flow wants to see their own prints land.
 *
 * WHY THE BROWSER TALKS TO HYPERLIQUID DIRECTLY rather than through our own server: this is the
 * user's account, their address, their agent key. Routing it through this box would mean holding
 * somebody's trading session on a machine that has no business knowing about it, and would put a
 * VPS between a person and their money for no gain. The chart data is ours, the account is theirs.
 *
 * The state object is REPLACED on every update rather than mutated, so a renderer can compare
 * references to decide whether to repaint.
 */
import { hl } from './sdk.js';
import { isTestnet } from './env.js';

const EMPTY = {
  address: null,
  connected: false,
  error: null,
  /* Nothing has arrived yet vs the account is genuinely empty - a panel that cannot tell those
     apart prints "$0.00" at somebody with money in the account. */
  ready: false,
  equity: 0,
  withdrawable: 0,
  marginUsed: 0,
  positions: [],       // [{ coin, szi, entryPx, positionValue, unrealizedPnl, roe, liquidationPx, leverage, marginUsed, maxLeverage }]
  openOrders: [],      // [{ oid, coin, side, sz, origSz, limitPx, triggerPx, orderType, reduceOnly, isTrigger, timestamp, cloid }]
  fills: [],           // newest first, capped
  marks: {},           // coin -> mark price
  agent: null,         // { address, validUntil } as the EXCHANGE reports it
};

const FILL_CAP = 200;

export function createAccount() {
  let state = { ...EMPTY };
  const watchers = new Set();
  let sub = null;          // { client, subs: [] }
  let generation = 0;      // guards against a late message from a torn-down subscription

  const emit = () => { for (const fn of watchers) { try { fn(state); } catch { /* one bad renderer must not stop the feed */ } } };
  const set = (patch) => { state = { ...state, ...patch }; emit(); };

  /** Subscribe to state changes. Fires immediately with what we have. Returns the unsubscribe. */
  function subscribe(fn) {
    watchers.add(fn);
    try { fn(state); } catch { /* as above */ }
    return () => watchers.delete(fn);
  }

  function readWebData(d) {
    const chs = d?.clearinghouseState;
    const ms = chs?.marginSummary || {};
    const positions = (chs?.assetPositions || [])
      .map((ap) => ap?.position)
      .filter((p) => p && Number(p.szi) !== 0)
      .map((p) => ({
        coin: p.coin,
        szi: Number(p.szi),
        entryPx: Number(p.entryPx),
        positionValue: Number(p.positionValue),
        unrealizedPnl: Number(p.unrealizedPnl),
        roe: Number(p.returnOnEquity) * 100,
        liquidationPx: p.liquidationPx == null ? null : Number(p.liquidationPx),
        marginUsed: Number(p.marginUsed),
        leverage: p.leverage ? { type: p.leverage.type, value: Number(p.leverage.value) } : null,
        funding: p.cumFunding ? Number(p.cumFunding.sinceOpen) : 0,
      }));

    /* Mark prices come alongside as a parallel array to the meta universe - same index, no key.
       Zip them here so nothing downstream has to know that. */
    const marks = {};
    const universe = d?.meta?.universe || [];
    const ctxs = d?.assetCtxs || [];
    for (let i = 0; i < universe.length; i++) {
      const px = Number(ctxs[i]?.markPx);
      if (universe[i]?.name && Number.isFinite(px)) marks[universe[i].name] = px;
    }

    const openOrders = (d?.openOrders || []).map((o) => ({
      oid: o.oid,
      coin: o.coin,
      side: o.side === 'B' ? 'buy' : 'sell',
      sz: Number(o.sz),
      origSz: Number(o.origSz ?? o.sz),
      limitPx: Number(o.limitPx),
      triggerPx: o.triggerPx != null && o.triggerPx !== '0.0' ? Number(o.triggerPx) : null,
      orderType: o.orderType || 'Limit',
      reduceOnly: !!o.reduceOnly,
      isTrigger: !!o.isTrigger,
      isPositionTpsl: !!o.isPositionTpsl,
      timestamp: Number(o.timestamp),
      cloid: o.cloid || null,
    }));

    set({
      ready: true,
      connected: true,
      error: null,
      equity: Number(ms.accountValue) || 0,
      withdrawable: Number(chs?.withdrawable) || 0,
      marginUsed: Number(ms.totalMarginUsed) || 0,
      positions,
      openOrders,
      marks,
      agent: d?.agentAddress
        ? { address: d.agentAddress, validUntil: d.agentValidUntil ? Number(d.agentValidUntil) : null }
        : null,
    });
  }

  function readFills(d) {
    const incoming = (d?.fills || []).map((f) => ({
      coin: f.coin,
      side: f.side === 'B' ? 'buy' : 'sell',
      px: Number(f.px),
      sz: Number(f.sz),
      time: Number(f.time),
      closedPnl: Number(f.closedPnl) || 0,
      fee: Number(f.fee) || 0,
      dir: f.dir || '',
      oid: f.oid,
      hash: f.hash,
      /* isSnapshot arrives once on subscribe with the recent history; after that every message is
         genuinely new. Without the flag the first message would look like 200 fresh fills. */
      snapshot: !!d?.isSnapshot,
    }));
    if (!incoming.length) return;
    const merged = d?.isSnapshot ? incoming.slice() : incoming.concat(state.fills);
    merged.sort((a, b) => b.time - a.time);
    set({ fills: merged.slice(0, FILL_CAP) });
  }

  /** Point the feed at an address. Safe to call with the same one - it is a no-op then. */
  async function attach(address) {
    if (!address) return detach();
    if (state.address === address && sub) return;
    await detach();
    const gen = ++generation;
    set({ ...EMPTY, address, connected: false, ready: false });
    try {
      const { SubscriptionClient, WebSocketTransport } = await hl();
      if (gen !== generation) return;
      const transport = new WebSocketTransport({ isTestnet: isTestnet() });
      const client = new SubscriptionClient({ transport });
      const subs = await Promise.all([
        client.webData2({ user: address }, (d) => { if (gen === generation) readWebData(d); }),
        client.userFills({ user: address }, (d) => { if (gen === generation) readFills(d); }),
      ]);
      if (gen !== generation) {
        for (const s of subs) { try { await s.unsubscribe(); } catch { /* already gone */ } }
        try { await transport.close(); } catch { /* already gone */ }
        return;
      }
      sub = { transport, client, subs };
    } catch (err) {
      if (gen === generation) set({ error: err?.message || String(err), connected: false });
    }
  }

  /** Stop the feed and forget the account. */
  async function detach() {
    generation++;
    const s = sub;
    sub = null;
    state = { ...EMPTY };
    emit();
    if (!s) return;
    for (const one of s.subs) { try { await one.unsubscribe(); } catch { /* already gone */ } }
    try { await s.transport.close(); } catch { /* already gone */ }
  }

  /** The position in one coin, or null. The panel asks this constantly. */
  const positionIn = (coin) => state.positions.find((p) => p.coin === coin) || null;

  /** The resting orders in one coin. */
  const ordersIn = (coin) => state.openOrders.filter((o) => o.coin === coin);

  return {
    subscribe,
    attach,
    detach,
    positionIn,
    ordersIn,
    get state() { return state; },
  };
}
