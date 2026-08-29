/* Live order book from Bybit's public WebSocket.
 *
 * Kept apart from the trade feed on purpose. A tape is a stream of independent facts: drop one and
 * you lose one print. A book is a stream of EDITS to a shared structure: drop one and every level
 * after it is wrong, silently, forever. So this carries machinery the tape does not need -
 * sequence checking, and a hard resubscribe when the sequence breaks.
 *
 * Bybit v5 `orderbook.{depth}.{symbol}`:
 *   type 'snapshot'  replace the book outright
 *   type 'delta'     apply edits; a size of "0" DELETES that price level
 *   u                update id, must advance by exactly one
 *   u === 1          the service restarted and a fresh snapshot is coming
 *
 * The deepest book pushes at 100ms; that is the exchange's own cadence, and this conflates on top
 * of it so a browser repaints at a rate a human can read rather than at the rate the book churns.
 *
 * Depth is NOT uniform across markets, and the failure is quiet: linear serves 500 levels, inverse
 * only 1/50/200, and asking inverse for 500 returns `success:false, "handler not found"` on the
 * subscribe response and then simply never sends data. Verified against the live socket. So the
 * depth is chosen per market AND the subscribe response is read, stepping down a level if the
 * exchange refuses - which also covers any symbol whose limits differ again.
 */

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
const DEPTHS = [500, 200, 50];
/* PUSHED WHEN DATA ARRIVES, floored, swept.
 *
 * The old design re-sent the book on a fixed 100ms timer, which added an average of 50ms - and up
 * to a full interval - of pure phase lag on top of the venue's own batching: an update landing
 * just after a tick sat in memory until the next one. The owner read that as "the ladder lags",
 * and he was right. Now a frame goes out the moment an upstream update lands, provided EMIT_MS
 * has passed since the previous frame; a sweep timer at the same cadence catches whatever the
 * floor deferred. The floor is what keeps a depth-50 stream (20ms upstream) from turning into 50
 * repaints a second nobody can read; at the 100ms cadence our depths actually push at, the floor
 * never engages and latency is the wire's. */
const EMIT_MS = 50;

export interface BookLevel {
  price: number;
  size: number;
}

/** Wire shape. Pairs, not objects: `{"price":64372.2,"size":1500}` costs 31 bytes to say what
 *  `[64372.2,1500]` says in 15, and this ships 400 of them five times a second to every viewer. */
export interface BookSnapshot {
  symbol: string;
  ts: number;
  updateId: number;
  b: [number, number][];
  a: [number, number][];
  /** Lowest bid and highest ask actually served - the honest edge of this ladder. */
  lo?: number | null;
  hi?: number | null;
  /** True when this carries the WHOLE ladder; false when it is only the fast-moving touch. */
  full?: boolean;
}

type Listener = (b: BookSnapshot) => void;

interface Book {
  symbol: string;
  levels: number;
  /** How many levels the last REST seed contributed, so the payload can say what it covers. */
  deepLevels?: number;
  bids: Map<number, number>;
  asks: Map<number, number>;
  /* THE SEED IS KEPT APART FROM THE SOCKET'S OWN BOOK, and that separation is the whole fix for
   * a book that printed a NEGATIVE spread.
   *
   * The seed used to be merged straight into these maps, under the socket's levels. That is fine
   * for one snapshot and wrong over time: a seeded level receives no deltas, so it is never
   * deleted, and thirty seconds later - after price has walked through it - a bid seeded above
   * the current best ask is still sitting there. The book crosses itself, the ladder shows a
   * negative spread, and nothing upstream is wrong.
   *
   * Held separately, the seed is REPLACED wholesale on every refresh and only ever contributes
   * levels BEYOND the range the socket itself covers - so the socket owns the touch absolutely,
   * a stale seeded level cannot outlive its snapshot, and a crossed book is not representable. */
  seedBids: Map<number, number>;
  seedAsks: Map<number, number>;
  updateId: number;
  ts: number;
  ready: boolean;
  gaps: number;
  listeners: Set<Listener>;
  dirty: boolean;
  timer: NodeJS.Timeout | null;
  seedTimer?: NodeJS.Timeout | null;
  /* WHEN THIS BOOK WAS LAST SEEDED, and it lives on the book on purpose.
   *
   * It used to be a module-level map keyed by symbol, which outlived the book it described - and
   * the book is thrown away the moment the last viewer leaves. So closing the panel and reopening
   * it inside half a minute produced a NEW book whose seed maps were empty and whose throttle
   * said "already done", and the ladder served the socket's own depth alone until the interval
   * came round: on inverse BTCUSD that is plus or minus a fifth of one per cent instead of three,
   * for up to thirty seconds, with Fit dutifully reporting the shallow number. The state and the
   * thing it is about now have the same lifetime, which is the only arrangement that cannot
   * drift. */
  seededAt?: number;
  /** Set when a seed lands, so the next frame carries the new depth instead of the next tenth. */
  freshSeed?: boolean;
  beat?: number;
  /** When the last frame actually went out - the floor requestEmit measures against. */
  lastEmit?: number;
}

const books = new Map<string, Book>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();
const isLinear = (symbol: string) => symbol.endsWith('USDT');

/** Which depth this symbol is currently subscribed at; steps down when the exchange refuses one. */
const depthOf = new Map<string, number>();
const startDepth = (symbol: string) => (isLinear(symbol) ? 500 : 200);
const topicFor = (symbol: string) => `orderbook.${depthOf.get(symbol) ?? startDepth(symbol)}.${symbol}`;

/** Apply one side's edits. A zero size is a delete, not a level with no size. */
function applySide(side: Map<number, number>, rows: [string, string][]): void {
  for (const [p, s] of rows) {
    const price = parseFloat(p);
    const size = parseFloat(s);
    if (!Number.isFinite(price)) continue;
    if (!Number.isFinite(size) || size === 0) side.delete(price);
    else side.set(price, size);
  }
}

/** Bids descend, asks ascend: the two halves of the ladder read outward from the spread. */
function snapshotOf(book: Book, limit: number): BookSnapshot {
  const sb = [...book.bids.entries()].sort((x, y) => y[0] - x[0]) as [number, number][];
  const sa = [...book.asks.entries()].sort((x, y) => x[0] - y[0]) as [number, number][];

  /* The seed extends the ladder; it never edits it. Only levels past the socket's own deepest
     level are taken, and never one that would sit on the wrong side of the touch. */
  const bestBid = sb.length ? sb[0]![0] : null;
  const bestAsk = sa.length ? sa[0]![0] : null;
  const floorBid = sb.length ? sb[sb.length - 1]![0] : Infinity;
  const ceilAsk = sa.length ? sa[sa.length - 1]![0] : -Infinity;
  const extraB = [...book.seedBids.entries()]
    .filter(([p]) => p < floorBid && (bestAsk === null || p < bestAsk))
    .sort((x, y) => y[0] - x[0]) as [number, number][];
  const extraA = [...book.seedAsks.entries()]
    .filter(([p]) => p > ceilAsk && (bestBid === null || p > bestBid))
    .sort((x, y) => x[0] - y[0]) as [number, number][];

  const b = sb.concat(extraB).slice(0, limit);
  const a = sa.concat(extraA).slice(0, limit);
  /* The RANGE this ladder actually covers, so the column can say it rather than implying it goes
     on forever. A DOM that shows a thousand levels and a DOM that shows fifty look identical
     until you read the edge prices. */
  const lo = b.length ? b[b.length - 1]![0] : null;
  const hi = a.length ? a[a.length - 1]![0] : null;
  return { symbol: book.symbol, ts: book.ts, updateId: book.updateId, b, a, lo, hi };
}

/* NEAR FAST, DEEP SLOW.
 *
 * Sending five hundred levels ten times a second costs 117 KB/s per viewer, and almost all of it
 * is waste: the far book is seeded from REST every thirty seconds and does not change in between,
 * so nine tenths of those bytes retransmit rows that are identical to the ones before them. Only
 * the levels around the touch actually move at the rate the socket delivers.
 *
 * So the touch goes at full rate and the whole ladder follows once a second, flagged so the
 * client knows which it received. A viewer sees the near book move continuously and the far book
 * settle a beat later, which is exactly the truth about how the two behave. */
const NEAR_LEVELS = 150;
function emit(book: Book): void {
  if (!book.dirty || !book.ready || !book.listeners.size) return;
  book.dirty = false;
  book.lastEmit = Date.now();
  book.beat = (book.beat ?? 0) + 1;
  /* A SEED THAT HAS JUST LANDED GOES OUT AT ONCE. Deep frames are one in ten by default, which
     is right for a book that only breathes - but the moment the far levels arrive, the ladder is
     holding a picture that is a hundred times shallower than the one available, and waiting up to
     a second to say so is the difference between a column that opens deep and one that visibly
     jumps. */
  const deep = book.levels > NEAR_LEVELS && (book.freshSeed || book.beat % 10 === 0);
  book.freshSeed = false;
  const snap = snapshotOf(book, deep ? book.levels : Math.min(book.levels, NEAR_LEVELS));
  snap.full = deep || book.levels <= NEAR_LEVELS;
  for (const fn of book.listeners) {
    try {
      fn(snap);
    } catch {
      /* one bad subscriber must not stop the others */
    }
  }
}

function ensureBook(symbol: string, levels: number): Book {
  let book = books.get(symbol);
  if (book) {
    book.levels = Math.max(book.levels, levels);
    return book;
  }
  book = {
    symbol,
    levels,
    bids: new Map(),
    asks: new Map(),
    seedBids: new Map(),
    seedAsks: new Map(),
    updateId: 0,
    ts: 0,
    ready: false,
    gaps: 0,
    listeners: new Set(),
    dirty: false,
    timer: null,
  };
  books.set(symbol, book);
  book.timer = setInterval(() => emit(book!), EMIT_MS);
  return book;
}

/** Throw the book away and ask for a new snapshot. Cheaper than serving a wrong ladder. */
function resync(symbol: string): void {
  const book = books.get(symbol);
  if (!book) return;
  book.bids.clear();
  book.asks.clear();
  book.updateId = 0;
  book.ready = false;
  book.gaps++;
  const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
  const entry = sockets.get(url);
  if (!entry?.ws) return;
  try {
    entry.ws.send(JSON.stringify({ op: 'unsubscribe', args: [topicFor(symbol)] }));
    entry.ws.send(JSON.stringify({ op: 'subscribe', args: [topicFor(symbol)] }));
    console.log(`[book] ${symbol} sequence gap, resubscribed`);
  } catch {
    /* the reconnect path will resubscribe everything */
  }
}

function onMessage(raw: string, url: string): void {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }

  /* A refused subscription is the quiet failure this whole module exists to avoid: the socket
     stays open, the topic never sends, and the chart shows an empty column forever. */
  if (msg.op === 'subscribe' && msg.success === false) {
    const m = /orderbook\.(\d+)\.(\S+?)(?:"|$|,)/.exec(String(msg.ret_msg ?? ''));
    const depth = m ? Number(m[1]) : NaN;
    const symbol = m ? m[2] : '';
    const next = DEPTHS[DEPTHS.indexOf(depth) + 1];
    console.log(`[book] ${msg.ret_msg}`);
    if (symbol && next) {
      depthOf.set(symbol, next);
      const entry = sockets.get(url);
      try {
        entry?.ws?.send(JSON.stringify({ op: 'subscribe', args: [topicFor(symbol)] }));
        console.log(`[book] ${symbol} retrying at depth ${next}`);
      } catch {
        /* the reconnect path will resubscribe */
      }
    }
    return;
  }

  if (typeof msg.topic !== 'string' || !msg.topic.startsWith('orderbook.') || !msg.data) return;

  const symbol: string = msg.data.s ?? msg.topic.split('.')[2];
  const book = books.get(symbol);
  if (!book) return;

  const u = Number(msg.data.u ?? 0);

  if (msg.type === 'snapshot' || u === 1) {
    book.bids.clear();
    book.asks.clear();
    applySide(book.bids, msg.data.b ?? []);
    applySide(book.asks, msg.data.a ?? []);
    book.updateId = u;
    book.ready = true;
  } else if (msg.type === 'delta') {
    if (!book.ready) return;                  // deltas before the first snapshot mean nothing
    if (u !== book.updateId + 1) {
      resync(symbol);
      return;
    }
    applySide(book.bids, msg.data.b ?? []);
    applySide(book.asks, msg.data.a ?? []);
    book.updateId = u;
  } else {
    return;
  }

  book.ts = Number(msg.ts ?? Date.now());
  book.dirty = true;
  requestEmit(book);
}

/** Send now if the floor allows; otherwise the sweep timer delivers it within EMIT_MS. */
function requestEmit(book: Book): void {
  if (Date.now() - (book.lastEmit ?? 0) >= EMIT_MS) emit(book);
}

/* ------------------------------------------------------------- the deep seed
 *
 * The socket is not the deepest source. Bybit's REST book returns a THOUSAND levels a side while
 * the socket tops out at 500 on linear and refuses anything past 200 on inverse - measured, not
 * assumed: 1000 levels covers roughly -4.6%/+2.8% of price on inverse BTCUSD against -0.19%/+0.18%
 * at the socket's 200. That difference is the whole distance between a ladder that shows the touch
 * and one that shows where size is actually parked.
 *
 * It is a SEED, not a source. The socket owns correctness - it is the thing with sequence numbers,
 * and a book is a stream of edits where one dropped message makes every later level silently wrong
 * - so the REST rows are merged UNDER the socket's own levels and never over them: any price the
 * socket has an opinion about keeps the socket's size. The seed is re-taken periodically because
 * the far levels it contributes receive no deltas and would otherwise age into fiction.
 *
 * One honest boundary, and it is the answer to "show me the orders at 50k": there are none. A
 * thousand levels is where the venue stops publishing, and the orders themselves thin to nothing
 * long before that. Where forced closes fire far from price is a different question with a
 * different answer - that is the liquidation map, not the book. */
const REST_URL = 'https://api.bybit.com/v5/market/orderbook';
const SEED_MS = 30_000;
const SEED_LIMIT = 1000;

async function seedDeep(symbol: string): Promise<void> {
  const now = Date.now();
  const book = books.get(symbol);
  if (!book) return;
  if (now - (book.seededAt ?? 0) < SEED_MS) return;
  /* The FIRST seed is attempted the moment a viewer subscribes, which is before the socket's own
     snapshot has arrived - and merging deep rows into an empty book would let the REST copy own
     the touch, which is exactly what this must never do. So an unready book is not a failure and
     must not consume the interval: it retries in a moment rather than in half a minute. Marking
     the attempt only on a real merge is what makes that true. */
  if (!book.ready) {
    setTimeout(() => void seedDeep(symbol), 1200);
    return;
  }
  book.seededAt = now;
  try {
    const category = isLinear(symbol) ? 'linear' : 'inverse';
    const res = await fetch(`${REST_URL}?category=${category}&symbol=${symbol}&limit=${SEED_LIMIT}`);
    if (!res.ok) return;
    const j = (await res.json()) as any;
    if (j.retCode !== 0 || !j.result) return;
    const live = books.get(symbol);
    if (!live || !live.ready) return;          // the socket has to own the near book first
    /* REPLACED, not merged. Anything the last snapshot contained and this one does not is gone
       from the venue, and keeping it would be inventing depth. */
    const fill = (side: Map<number, number>, rows: [string, string][]) => {
      side.clear();
      for (const [p, sz] of rows ?? []) {
        const price = parseFloat(p);
        const size = parseFloat(sz);
        if (!Number.isFinite(price) || !Number.isFinite(size) || size === 0) continue;
        side.set(price, size);
      }
    };
    fill(live.seedBids, j.result.b);
    fill(live.seedAsks, j.result.a);
    live.deepLevels = Math.max(live.seedBids.size, live.seedAsks.size);
    live.dirty = true;
    live.freshSeed = true;
    requestEmit(live);
  } catch {
    /* the socket book is still correct without the seed; depth is a bonus, not a dependency */
  }
}

function connect(symbol: string): void {
  const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
  if (!depthOf.has(symbol)) depthOf.set(symbol, startDepth(symbol));
  const topic = topicFor(symbol);
  let entry = sockets.get(url);
  if (!entry) {
    entry = { ws: null, symbols: new Set(), retry: 0 };
    sockets.set(url, entry);
  }
  entry.symbols.add(symbol);

  if (entry.ws) {
    try {
      entry.ws.send(JSON.stringify({ op: 'subscribe', args: [topic] }));
    } catch {
      /* the reconnect path resubscribes everything */
    }
    return;
  }

  const ws = new WebSocket(url);
  entry.ws = ws;

  ws.addEventListener('open', () => {
    entry!.retry = 0;
    ws.send(JSON.stringify({
      op: 'subscribe',
      args: [...entry!.symbols].map((s) => topicFor(s)),
    }));
    console.log(`[book] connected ${url} (${[...entry!.symbols].join(', ')})`);
  });

  ws.addEventListener('message', (ev: any) => onMessage(String(ev.data), url));

  const drop = () => {
    if (entry!.ws !== ws) return;
    entry!.ws = null;
    // a dropped connection means the book is stale: every symbol on it must resnapshot
    for (const s of entry!.symbols) {
      const book = books.get(s);
      if (book) {
        book.ready = false;
        book.bids.clear();
        book.asks.clear();
        book.updateId = 0;
      }
    }
    const wait = Math.min(30_000, 1000 * 2 ** entry!.retry++);
    console.log(`[book] ${url} disconnected, retrying in ${wait}ms`);
    setTimeout(() => {
      if (entry!.symbols.size) connect([...entry!.symbols][0]!);
    }, wait);
  };
  ws.addEventListener('close', drop);
  ws.addEventListener('error', drop);

  const ping = setInterval(() => {
    try {
      if (entry!.ws === ws) ws.send(JSON.stringify({ op: 'ping' }));
      else clearInterval(ping);
    } catch {
      clearInterval(ping);
    }
  }, 15_000);
}

/** Subscribe to one symbol's book. Returns an unsubscribe function.
 *  Named for its venue: the Hyperliquid heatmap feed exports a `subscribeBook` of its own, and two
 *  different books behind one name in the server would be a genuinely nasty bug to read. */
export function subscribeBybitBook(symbol: string, fn: Listener, levels = 120): () => void {
  /* 200 was the SOCKET's inverse ceiling, and it silently truncated the REST seed that now goes
     ten times deeper. The cap tracks what can actually be served, not what one transport allows. */
  const book = ensureBook(symbol, Math.max(10, Math.min(SEED_LIMIT, levels)));
  const first = book.listeners.size === 0;
  book.listeners.add(fn);
  /* Depth arrives a moment after the socket does, and is refreshed on the same cadence for as
     long as anyone is watching. */
  void seedDeep(symbol);
  if (!book.seedTimer) {
    book.seedTimer = setInterval(() => { if (book!.listeners.size) void seedDeep(symbol); }, SEED_MS);
    book.seedTimer.unref?.();
  }
  if (first) connect(symbol);
  else if (book.ready) fn(snapshotOf(book, book.levels));   // a joiner sees the book immediately

  return () => {
    book.listeners.delete(fn);
    if (book.listeners.size) return;
    // last viewer left: drop the upstream subscription rather than keep decoding a book nobody reads
    const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
    const entry = sockets.get(url);
    if (entry?.ws) {
      try {
        entry.ws.send(JSON.stringify({ op: 'unsubscribe', args: [topicFor(symbol)] }));
      } catch {
        /* closing anyway */
      }
    }
    entry?.symbols.delete(symbol);
    if (book.timer) clearInterval(book.timer);
    /* The seed interval was left running against a book nobody holds - it did no damage because
       it looks the symbol up again each time, but a timer with no owner is a leak waiting to
       become one. */
    if (book.seedTimer) clearInterval(book.seedTimer);
    books.delete(symbol);
  };
}

/** What the status endpoint reports, so a stale book is visible rather than silently wrong. */
export function bybitBookStatus() {
  return {
    books: [...books.values()].map((b) => ({
      symbol: b.symbol,
      ready: b.ready,
      levels: b.bids.size + b.asks.size,
      updateId: b.updateId,
      gaps: b.gaps,
      listeners: b.listeners.size,
      ageMs: b.ts ? Date.now() - b.ts : null,
    })),
    sockets: [...sockets.entries()].map(([url, e]) => ({
      url, connected: !!e.ws, symbols: [...e.symbols],
    })),
  };
}
