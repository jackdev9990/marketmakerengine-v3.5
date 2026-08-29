/* ASKING A WALLET ABOUT ITS OWN FILLS, WITHOUT SPENDING THE REQUEST BUDGET.
 *
 * The liquidation feed's whole cost is one question - "was this wallet's last trade a forced one" -
 * and it was being asked over REST. `userFillsByTime` is one of Hyperliquid's heavy calls: the
 * venue meters /info by weight per IP, and on production this feed's adaptive ceiling had settled
 * at THIRTY lookups a minute with six hundred candidates a minute turned away. Measured against the
 * reference channel on 2026-08-23, ours published three of the twenty-one liquidations it did.
 * That is not a formatting difference, and no amount of tuning the ceiling fixes it: the budget is
 * the budget, and the liquidation map next door needs some of it.
 *
 * The same question has a second door, and it is free.
 *
 * `userFills` is a PUBLIC websocket subscription - any address, not only your own - and it opens
 * with a SNAPSHOT of that wallet's last thirty fills, carrying the same `liquidation` object the
 * REST response does. So: subscribe, take the snapshot, unsubscribe, next wallet. Nothing is spent
 * from the /info weight budget at all.
 *
 * MEASURED BEFORE IT WAS BUILT, because "websockets are free" is exactly the kind of thing that is
 * only true until the venue disagrees:
 *
 *   - the fifteen-user cap is PER CONNECTION, not per IP. Three sockets each accepted fifteen
 *     wallets; the sixteenth on each got "Cannot track more than 15 total users."
 *   - one socket rotated sixty wallets in 14.2 seconds - 254 a minute - with zero errors.
 *   - the snapshot is thirty fills, reaching a median of four hours back. A REST lookup asked
 *     about three minutes.
 *
 * Hyperliquid's own limit on the other side of this is two thousand messages a minute per IP, and
 * a rotation costs two of them (subscribe, unsubscribe). The governor below sits well under that,
 * because this box also runs a trade socket, a book socket and the tape.
 *
 * There is a SECOND mode here, and it is the better one where it fits: a wallet the map already
 * says is standing at its liquidation price does not need to be polled at all. It gets a slot and
 * KEEPS it, and its liquidation arrives on the socket the moment it happens rather than whenever
 * the rotation next comes round.
 */

const WS_URL = 'wss://api.hyperliquid.xyz/ws';

/* The venue's own cap is fifteen per connection - the sixteenth gets "Cannot track more than 15
   total users." - and this sits UNDER it on purpose. A rotation frees a slot by unsubscribing and
   reuses it in the same breath, and the venue's own bookkeeping of who is tracked need not be
   instantaneous; leaving three empty is what stops a race there from costing a wallet a five-second
   timeout. Twelve across three sockets is thirty-six in flight, and a snapshot answers in well
   under a second, so the slots are never what limits the rate. */
const SLOTS = 12;

/* Sockets in the pool. Six is seventy-two wallets in flight - the pool exists so a persistent watch
   cannot starve the rotation, so one socket bouncing does not stop the channel, and because the
   venue's cap counts SLOT REUSE: the same number of rotations spread over more sockets means each
   slot is reused less often. The census measured that directly - at four sockets and 360 rotations
   a minute, a quarter of its asks came back as the fifteen-user cap; at six, one in five hundred. */
const SOCKETS = Math.max(1, Number(process.env.HL_FILLS_SOCKETS ?? 6));

/* THE GOVERNOR, and it is still under half of what the venue allows.
 *
 * 480 rotations a minute is 960 messages against the venue's 2000/min per IP, leaving the trade
 * socket, the book, the tape and the chain stream their own room. It began at 240, went to 320
 * when the tape widened from forty markets to a hundred and twelve, and to 480 when the maker
 * filter stopped turning cascade victims away: the first minute after that change asked 404 times
 * and drained the bucket, which is the channel saying it has more to ask about than it is allowed
 * to. It is sixteen times the REST ceiling it replaced and it costs nothing that the liquidation
 * map is competing for. */
const SUBS_PER_MIN = Math.max(30, Number(process.env.HL_FILLS_SUBS_MIN ?? 480));

/* How long a snapshot has to arrive before the slot is taken back. Measured at well under a
   second; five seconds is the socket being unwell rather than the venue being slow. */
const SNAPSHOT_MS = Number(process.env.HL_FILLS_SNAPSHOT_MS ?? 5000);

/* A bounded backlog. A cascade names more wallets than any budget can ask about, so the queue is
   trimmed by SIZE - the caller's own ordering - rather than by age, and the same rule the REST
   queue used applies: what gets dropped is the least interesting candidate, not the newest. */
const QUEUE_MAX = Number(process.env.HL_FILLS_QUEUE ?? 400);

export interface RawFill { [k: string]: unknown }

interface Waiting {
  addr: string;
  usd: number;
  resolve: (fills: RawFill[] | null) => void;
}

interface Slot {
  addr: string;
  /** a rotation slot resolves and frees; a persistent watch holds until it is dropped */
  persistent: boolean;
  waiter?: Waiting;
  timer?: NodeJS.Timeout;
}

interface Sock {
  ws: WebSocket | null;
  ready: boolean;
  slots: Map<string, Slot>;
  retry: number;
}

const socks: Sock[] = [];
const queue: Waiting[] = [];
const pendingAddrs = new Set<string>();
/** Wallets that hold a slot for as long as the map says they are standing at the edge. */
const watched = new Map<string, (fills: RawFill[]) => void>();

let tokens = SUBS_PER_MIN;
let tokensAt = 0;
let started = false;

const status = {
  sockets: 0, connected: 0, slotsUsed: 0, watching: 0,
  asked: 0, answered: 0, timedOut: 0, dropped: 0, queued: 0,
  errors: 0, lastError: '',
};

export const hlFillsWsStatus = () => ({
  ...status,
  slotsUsed: socks.reduce((n, s) => n + s.slots.size, 0),
  connected: socks.filter((s) => s.ready).length,
  watching: watched.size,
  queued: queue.length,
  tokens: Math.floor(tokens),
});

/* The bucket refills continuously rather than in one lump a minute: a lump lets the whole minute's
   allowance leave at once, which is exactly the shape of traffic a venue counts hardest. */
function takeToken(): boolean {
  const now = Date.now();
  if (!tokensAt) tokensAt = now;
  tokens = Math.min(SUBS_PER_MIN, tokens + ((now - tokensAt) / 60_000) * SUBS_PER_MIN);
  tokensAt = now;
  if (tokens < 1) return false;
  tokens -= 1;
  return true;
}

/** Is there room to ask about another wallet? The feed uses this to choose which door to use. */
export function hlFillsWsReady(): boolean {
  if (!socks.some((s) => s.ready)) return false;
  return queue.length < QUEUE_MAX;
}

function send(sock: Sock, body: unknown): boolean {
  try {
    sock.ws?.send(JSON.stringify(body));
    return true;
  } catch {
    return false;
  }
}

const subMsg = (addr: string, method: 'subscribe' | 'unsubscribe') =>
  ({ method, subscription: { type: 'userFills', user: addr } });

/** Free a rotation slot and answer whoever was waiting on it. */
function finish(sock: Sock, addr: string, fills: RawFill[] | null): void {
  const slot = sock.slots.get(addr);
  if (!slot || slot.persistent) return;
  if (slot.timer) clearTimeout(slot.timer);
  sock.slots.delete(addr);
  pendingAddrs.delete(addr);
  send(sock, subMsg(addr, 'unsubscribe'));
  slot.waiter?.resolve(fills);
  pump();
}

function onMessage(sock: Sock, raw: string): void {
  let msg: any;
  try { msg = JSON.parse(raw); } catch { return; }
  if (msg?.channel === 'error') {
    status.errors++;
    status.lastError = String(msg.data ?? '').slice(0, 120);
    /* The error that matters operationally is the slot cap, and it means our bookkeeping has
       drifted from the venue's - so the wallet it refused is answered as unknown rather than left
       holding a slot that does not exist. */
    const m = /(0x[0-9a-f]{40})/i.exec(String(msg.data ?? ''));
    if (m?.[1]) finish(sock, m[1].toLowerCase(), null);
    return;
  }
  if (msg?.channel !== 'userFills' || !msg.data) return;
  const addr = String(msg.data.user ?? '').toLowerCase();
  const fills: RawFill[] = Array.isArray(msg.data.fills) ? msg.data.fills : [];
  const slot = sock.slots.get(addr);
  if (!slot) return;
  if (slot.persistent) {
    /* A watched wallet reports for as long as it is watched. The snapshot counts too: it is how a
       liquidation that happened between the map noticing the wallet and the socket attaching still
       reaches the feed. */
    try { watched.get(addr)?.(fills); } catch { /* one bad consumer must not stop the socket */ }
    return;
  }
  /* ONLY THE SNAPSHOT ANSWERS. A live update can land between the subscribe and the unsubscribe -
     the wallet is trading, that is why we are asking - and taking one of those for the answer
     would resolve with a single fill and drop the thirty this was for. If no snapshot ever comes
     the slot's own timeout frees it. */
  if (msg.data.isSnapshot !== true) return;
  status.answered++;
  finish(sock, addr, fills);
}

function connect(i: number): void {
  const sock: Sock = socks[i] ?? { ws: null, ready: false, slots: new Map(), retry: 0 };
  socks[i] = sock;
  let ws: WebSocket;
  try {
    ws = new WebSocket(WS_URL);
  } catch {
    setTimeout(() => connect(i), 5000).unref?.();
    return;
  }
  sock.ws = ws;
  sock.ready = false;
  ws.addEventListener('open', () => {
    sock.ready = true;
    sock.retry = 0;
    /* Everything this socket was holding went with the old connection. Rotation slots are answered
       as unknown - the caller will be asked again by the next trade - and persistent watches are
       re-attached, because nothing else will re-attach them. */
    for (const [addr, slot] of [...sock.slots]) {
      if (!slot.persistent) { finish(sock, addr, null); continue; }
      send(sock, subMsg(addr, 'subscribe'));
    }
    pump();
  });
  ws.addEventListener('message', (ev: MessageEvent) => onMessage(sock, String(ev.data)));
  const bounce = () => {
    if (sock.ws !== ws) return;
    sock.ready = false;
    try { ws.close(); } catch { /* already gone */ }
    for (const [addr, slot] of [...sock.slots]) if (!slot.persistent) finish(sock, addr, null);
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(sock.retry++, 5));
    setTimeout(() => connect(i), wait).unref?.();
  };
  ws.addEventListener('close', bounce);
  ws.addEventListener('error', bounce);
  /* THE VENUE HANGS UP ON A QUIET SOCKET. Hyperliquid drops a connection it has not heard from in
     sixty seconds, and a rotation socket goes quiet whenever the tape does - which is precisely the
     market where a liquidation is worth catching. The book socket next door has pinged on thirty
     seconds since it was written; this one was observed dropping all three connections at once
     without it. */
  const ping = setInterval(() => {
    if (sock.ws !== ws) { clearInterval(ping); return; }
    send(sock, { method: 'ping' });
  }, 30_000);
  ping.unref?.();
}

/** The socket with the most room, or null when every slot is taken. */
function freeSock(): Sock | null {
  let best: Sock | null = null;
  for (const s of socks) {
    if (!s.ready || s.slots.size >= SLOTS) continue;
    if (!best || s.slots.size < best.slots.size) best = s;
  }
  return best;
}

function pump(): void {
  while (queue.length) {
    const sock = freeSock();
    if (!sock) return;
    if (!takeToken()) return;
    /* Biggest print first, the same rule the REST queue used: when the budget binds it should bind
       on the least interesting candidate. The queue is short enough that a linear pick is cheaper
       than maintaining a heap. */
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i]!.usd > queue[bi]!.usd) bi = i;
    const w = queue.splice(bi, 1)[0]!;
    const slot: Slot = { addr: w.addr, persistent: false, waiter: w };
    sock.slots.set(w.addr, slot);
    status.asked++;
    if (!send(sock, subMsg(w.addr, 'subscribe'))) {
      sock.slots.delete(w.addr);
      pendingAddrs.delete(w.addr);
      w.resolve(null);
      continue;
    }
    slot.timer = setTimeout(() => { status.timedOut++; finish(sock, w.addr, null); }, SNAPSHOT_MS);
    slot.timer.unref?.();
  }
}

/**
 * What has this wallet traded lately? Resolves with its last fills, or null when the channel could
 * not answer - in which case the caller still has REST.
 */
export function hlAskFills(address: string, usd = 0): Promise<RawFill[] | null> {
  const addr = address.toLowerCase();
  if (!started || pendingAddrs.has(addr)) return Promise.resolve(null);
  /* A wallet already holding a persistent slot needs no rotation: its fills arrive anyway. */
  if (watched.has(addr)) return Promise.resolve(null);
  return new Promise((resolve) => {
    if (queue.length >= QUEUE_MAX) {
      /* Full. Displace the smallest waiting candidate rather than refusing the new one, so a
         cascade's big names push out the small ones already in line. */
      let si = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i]!.usd < queue[si]!.usd) si = i;
      if (queue[si]!.usd >= usd) { status.dropped++; resolve(null); return; }
      const out = queue.splice(si, 1)[0]!;
      pendingAddrs.delete(out.addr);
      status.dropped++;
      out.resolve(null);
    }
    pendingAddrs.add(addr);
    queue.push({ addr, usd, resolve });
    pump();
  });
}

/**
 * Hold a slot on these wallets for as long as they are given, and report every fill they take.
 *
 * This is for the accounts the liquidation map has measured standing at their own liquidation
 * price. Polling them is the wrong shape - the event is instantaneous and the rotation is a minute
 * wide - and there are few enough of them to hold open.
 */
export function hlWatchFills(addresses: string[], onFills: (addr: string, fills: RawFill[]) => void): void {
  if (!started) return;
  const want = new Set(addresses.map((a) => a.toLowerCase()).filter((a) => /^0x[0-9a-f]{40}$/.test(a)));
  /* Room for the rotation is what stops a wide at-risk list turning the channel into nothing but
     watches: a third of the pool at most. */
  const cap = Math.max(1, Math.floor((SOCKETS * SLOTS) / 3));
  const keep = [...want].slice(0, cap);
  const keepSet = new Set(keep);
  for (const [addr] of [...watched]) {
    if (keepSet.has(addr)) continue;
    watched.delete(addr);
    for (const s of socks) {
      if (!s.slots.get(addr)?.persistent) continue;
      s.slots.delete(addr);
      send(s, subMsg(addr, 'unsubscribe'));
    }
  }
  for (const addr of keep) {
    if (watched.has(addr)) continue;
    const sock = freeSock();
    if (!sock) break;
    if (!takeToken()) break;
    watched.set(addr, (fills) => onFills(addr, fills));
    sock.slots.set(addr, { addr, persistent: true });
    send(sock, subMsg(addr, 'subscribe'));
  }
  pump();
}

/** Open the pool. Safe to call more than once. */
export function startHlFillsWs(): void {
  if (started) return;
  started = true;
  status.sockets = SOCKETS;
  tokensAt = Date.now();
  for (let i = 0; i < SOCKETS; i++) connect(i);
  /* The queue is drained by arrivals and by slots freeing, and both can be quiet at the moment a
     token finally refills - so something has to come back and look. */
  setInterval(pump, 250).unref?.();
}
