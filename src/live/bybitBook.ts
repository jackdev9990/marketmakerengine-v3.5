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
 * Depth 500 pushes at 100ms; that is the exchange's own cadence, and this conflates on top of it
 * so a browser repaints at a rate a human can read rather than at the rate the book churns.
 */

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
const DEPTH = 500;
const EMIT_MS = 200;

export interface BookLevel {
  price: number;
  size: number;
}

export interface BookSnapshot {
  symbol: string;
  ts: number;
  updateId: number;
  bids: BookLevel[];
  asks: BookLevel[];
}

type Listener = (b: BookSnapshot) => void;

interface Book {
  symbol: string;
  bids: Map<number, number>;
  asks: Map<number, number>;
  updateId: number;
  ts: number;
  ready: boolean;
  gaps: number;
  listeners: Set<Listener>;
  dirty: boolean;
  timer: NodeJS.Timeout | null;
}

const books = new Map<string, Book>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();
const isLinear = (symbol: string) => symbol.endsWith('USDT');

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
  const bids = [...book.bids.entries()].map(([price, size]) => ({ price, size }))
    .sort((a, b) => b.price - a.price).slice(0, limit);
  const asks = [...book.asks.entries()].map(([price, size]) => ({ price, size }))
    .sort((a, b) => a.price - b.price).slice(0, limit);
  return { symbol: book.symbol, ts: book.ts, updateId: book.updateId, bids, asks };
}

function emit(book: Book): void {
  if (!book.dirty || !book.ready || !book.listeners.size) return;
  book.dirty = false;
  const snap = snapshotOf(book, 200);
  for (const fn of book.listeners) {
    try {
      fn(snap);
    } catch {
      /* one bad subscriber must not stop the others */
    }
  }
}

function ensureBook(symbol: string): Book {
  let book = books.get(symbol);
  if (book) return book;
  book = {
    symbol,
    bids: new Map(),
    asks: new Map(),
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
    entry.ws.send(JSON.stringify({ op: 'unsubscribe', args: [`orderbook.${DEPTH}.${symbol}`] }));
    entry.ws.send(JSON.stringify({ op: 'subscribe', args: [`orderbook.${DEPTH}.${symbol}`] }));
    console.log(`[book] ${symbol} sequence gap, resubscribed`);
  } catch {
    /* the reconnect path will resubscribe everything */
  }
}

function onMessage(raw: string): void {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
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
}

function connect(symbol: string): void {
  const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
  const topic = `orderbook.${DEPTH}.${symbol}`;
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
      args: [...entry!.symbols].map((s) => `orderbook.${DEPTH}.${s}`),
    }));
    console.log(`[book] connected ${url} (${[...entry!.symbols].join(', ')})`);
  });

  ws.addEventListener('message', (ev: any) => onMessage(String(ev.data)));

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
export function subscribeBybitBook(symbol: string, fn: Listener): () => void {
  const book = ensureBook(symbol);
  const first = book.listeners.size === 0;
  book.listeners.add(fn);
  if (first) connect(symbol);
  else if (book.ready) fn(snapshotOf(book, 200));   // a joiner sees the book immediately

  return () => {
    book.listeners.delete(fn);
    if (book.listeners.size) return;
    // last viewer left: drop the upstream subscription rather than keep decoding a book nobody reads
    const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
    const entry = sockets.get(url);
    if (entry?.ws) {
      try {
        entry.ws.send(JSON.stringify({ op: 'unsubscribe', args: [`orderbook.${DEPTH}.${symbol}`] }));
      } catch {
        /* closing anyway */
      }
    }
    entry?.symbols.delete(symbol);
    if (book.timer) clearInterval(book.timer);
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
