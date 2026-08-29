/* THE ART A ROW WEARS, KNOWN BEFORE THE ROW IS DRAWN.
 *
 * "The logos load in slow." They did, and not because the pictures were slow: the bytes are on
 * this origin behind a week of cache-control, so the SECOND time a browser draws BTC's mark there
 * is no network at all. What was slow was the QUESTION. Every mount started with an empty set of
 * what this install holds art for, so the first page of a feed - a page whose rows are BTC, ETH,
 * SOL, the same eight markets as every other page - painted its initials, waited 400ms for a
 * coalescing timer, waited again for `/api/logos` to answer, and only then put the pictures in.
 * A quarter of a second minimum, on a reload, for an answer the tab already knew yesterday.
 *
 * So the answer is REMEMBERED, in localStorage, across reloads and across tabs. A mark for an
 * asset does not change on a timescale a chart cares about - that is the same reasoning the
 * server's own `max-age=604800` is built on - so the set of names this install has art for is
 * cached for a week, hydrated SYNCHRONOUSLY at module load, and read before the first row exists.
 * A returning reader gets art in the first frame, off the browser's disk cache, with no request.
 *
 * ONE CACHE FOR THE WHOLE PAGE, not one per mount. The split grid can hold a feed beside a
 * watchlist beside a picker, and three views asking the same question three times is three
 * requests where one will do. The in-flight ask is shared, so a burst of rows from history and a
 * burst from the socket land in a single query.
 *
 * A NAME THAT HAS NO ART IS NOT AN ERROR and must not become a request forever: DXY is not a coin.
 * The per-name ask budget is kept here rather than in the view, so it survives a mount closing and
 * reopening - and it is per NAME, not global, because this page meets markets it has never seen.
 */

const KEY = 'orderflow.logoart.v1';
/* A week, the same life the bytes get from the server. Long enough that a daily reader never
   waits, short enough that art added to a fresh install is not hidden for a month. */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
/* Four asks per name. The server downloads what it does not hold in the background at one asset
   every 140ms, so four polls is a minute and a half for the queue to reach it. */
const ASKS = 4;
/* Small enough that it is imperceptible, large enough that a page of history and the socket row
   that lands beside it are one question. The old 400 was a quarter of the wait. */
const COALESCE_MS = 40;
/* The route takes 200 names and 2,000 characters of query. */
const BATCH = 120;

/** Names this install is known to hold art for. */
const have = new Set();
/** How many times each name has been asked about, this install, this week. */
const asked = new Map();
/** Names waiting to go into the next question. */
const pending = new Set();
const listeners = new Set();
let timer = null;
let saveTimer = null;

const store = () => {
  try { return window.localStorage; } catch { return null; }
};

/* Hydrated at module load, before any view mounts, so `hasArt` is true for a returning reader on
   the very first row it is asked about. A corrupt or old record is simply dropped. */
(() => {
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return;
    const rec = JSON.parse(raw);
    if (!rec || !Array.isArray(rec.have)) return;
    if (!(typeof rec.t === 'number') || Date.now() - rec.t > TTL_MS) return;
    for (const k of rec.have) if (typeof k === 'string' && k) have.add(k);
  } catch { /* nothing remembered: the first ask fills it */ }
})();

const save = () => {
  if (saveTimer) return;
  /* Written on a trailing timer: a cold feed confirms art in bursts and this is a whole-array
     serialise, which does not belong on the path a row is drawn on. */
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { store()?.setItem(KEY, JSON.stringify({ t: Date.now(), have: [...have] })); } catch { /* full or private: the cache is an optimisation */ }
  }, 500);
};

/** Does this install hold art for that name RIGHT NOW - answered without a request. */
export const hasArt = (key) => !!key && have.has(key);

/** Told whenever new names gain art, so a drawn row can put its picture in place. */
export function onArt(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const announce = () => {
  for (const fn of listeners) {
    try { fn(); } catch { /* one view's paint must not stop another's */ }
  }
};

const ask = async () => {
  const want = [];
  for (const k of pending) {
    pending.delete(k);
    if (have.has(k)) continue;
    const n = asked.get(k) ?? 0;
    if (n >= ASKS) continue;
    asked.set(k, n + 1);
    want.push(k);
    if (want.length >= BATCH) break;
  }
  if (!want.length) return;
  try {
    const r = await fetch(`/api/logos?syms=${encodeURIComponent(want.join(','))}`).then((x) => x.json());
    if (!r || !Array.isArray(r.have)) return;
    const before = have.size;
    for (const b of r.have) have.add(b);
    if (have.size === before) return;
    save();
    announce();
  } catch { /* the initials stand until the next poll */ }
};

/**
 * Ask about these names. Cheap to call on every row of every page: a name already known, already
 * queued, or already out of budget costs nothing, and what is left is one coalesced request.
 */
export function wantArt(keys) {
  let fresh = false;
  for (const k of keys) {
    if (!k || have.has(k) || pending.has(k)) continue;
    if ((asked.get(k) ?? 0) >= ASKS) continue;
    pending.add(k);
    fresh = true;
  }
  if (!fresh || timer) return;
  timer = setTimeout(() => { timer = null; void ask(); }, COALESCE_MS);
}

/**
 * Let a name be asked about again - after a poll interval, for art the server was still
 * downloading when this tab last asked. Without it the budget is spent in the first two seconds of
 * a mount and a coin whose art landed a minute later never appears until the tab is reloaded.
 */
export function retryArt(keys) {
  for (const k of keys) if (k && !have.has(k)) asked.delete(k);
  wantArt(keys);
}

/** The bytes for a name. One URL per asset, cached hard by the server; see src/server/logos.ts. */
export const artUrl = (key) => `/api/logo/${encodeURIComponent(key)}`;

/** A name this install turns out NOT to have art for after all - the picture failed to decode. */
export function forgetArt(key) {
  if (!key || !have.has(key)) return;
  have.delete(key);
  asked.set(key, ASKS);
  save();
}
