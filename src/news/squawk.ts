/* The squawk lane: the same wire the feed carries, decided a second time for the EAR.
 *
 * subscribeNews() hands over batches that are already deduped, tagged and new-only - the store
 * did that work and the stream fans the exact same rows out. What a voice adds that a column
 * does not is the cost of being wrong: a repeated row on screen is skimmed past, a repeated
 * sentence is INTERRUPTED, and two voices over each other are worse than either. So this lane
 * runs its own second gate on top of the store's:
 *
 *   - the speakable text is hashed and kept for 72 HOURS, across restarts, because the store's
 *     in-memory window dies with the process and a boot re-reads enough of the day to re-speak
 *     an hour the desk already heard;
 *   - one synthesizer, strictly serialized. Piper shares this box's CPU with the chart server;
 *     two concurrent syntheses are not twice as fast, they are two jitters.
 *
 * Synthesis is EAGER but only while somebody is listening: every armed browser holds one SSE
 * connection with ?armed=1, and `armed` is that count. Nobody armed -> headlines still flow to
 * the ticker, nothing is synthesized, no CPU is spent reading an empty room. The first armed
 * client to want an item that is not ready triggers it on demand (audioFor), so arming mid-
 * stream speaks the NEXT headline, never a backlog.
 *
 * Piper itself is a separate resident service - see piper.ts for why, deploy/piper-tts.service
 * for the unit.
 */
import { subscribeNews } from './poller.js';
import { speakable } from './speak.js';
import { synthesize, piperStatus } from './piper.js';
import type { NewsItem } from './types.js';

export interface SquawkItem {
  /** Monotonic within this process; the client's queue orders on it. */
  seq: number;
  id: string;
  ts: number;
  src: string;
  title: string;
  /** What the voice actually says. On the wire so the client can show it. */
  speak: string;
  hash: string | null;
  state: 'pending' | 'ready' | 'failed';
  ms: number | null;
}

const RING_MAX = 250;
const DUP_TTL = 72 * 3_600_000;

const ring: SquawkItem[] = [];
const byId = new Map<string, SquawkItem>();
const seen = new Map<string, number>();
let seq = 0;
let armed = 0;
let started = false;

type Listener = (evt: unknown) => void;
const listeners = new Set<Listener>();
const fan = (evt: unknown) => {
  for (const fn of [...listeners]) {
    try { fn(evt); } catch { /* one stuck browser must not stall the lane */ }
  }
};

export function subscribeSquawk(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The count of armed browsers, maintained by the SSE route (+1 on open, -1 on close). */
export function setArmed(delta: number): void {
  const was = armed;
  armed = Math.max(0, armed + delta);
  if (armed > 0 && was === 0) kick();
}

export function recentSquawk(limit = 40): SquawkItem[] {
  return ring.slice(-limit).reverse();
}

export function squawkStatus() {
  const ready = ring.filter((r) => r.state === 'ready');
  const timed = ready.filter((r) => (r.ms ?? 0) > 0);
  return {
    piper: piperStatus(),
    armed,
    ring: ring.length,
    spoken: ready.length,
    failed: ring.filter((r) => r.state === 'failed').length,
    avgMs: timed.length ? Math.round(timed.reduce((a, r) => a + (r.ms ?? 0), 0) / timed.length) : null,
  };
}

/* ONE SYNTHESIS AT A TIME, ever. The chain survives rejections - one failed headline must not
 * silence every later one, which is the same rule the X lane runs on. */
let chain: Promise<unknown> = Promise.resolve();

function ensureAudio(item: SquawkItem): void {
  if (item.state !== 'pending') return;
  chain = chain
    .then(async () => {
      if (item.state !== 'pending') return;
      const r = await synthesize(item.speak);
      if (r) {
        item.hash = r.hash;
        item.ms = r.ms;
        item.state = 'ready';
      } else {
        item.state = 'failed';
      }
      fan({ type: 'audio', id: item.id, hash: item.hash, state: item.state, ms: item.ms });
    })
    .catch(() => {
      item.state = 'failed';
      fan({ type: 'audio', id: item.id, hash: null, state: 'failed', ms: null });
    });
}

/** Arming mid-stream: speak what is already pending, oldest first. */
function kick(): void {
  for (const it of ring) {
    if (it.state === 'pending') ensureAudio(it);
  }
}

function handle(item: NewsItem): void {
  const speak = speakable(item.title);
  if (speak.length < 8) return;
  const key = speak.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const now = Date.now();
  const at = seen.get(key);
  if (at != null && now - at < DUP_TTL) return;
  seen.set(key, now);
  if (seen.size > 4_000) {
    for (const [k, t] of seen) {
      if (now - t > DUP_TTL) seen.delete(k);
    }
  }
  const sq: SquawkItem = {
    seq: ++seq, id: item.id, ts: item.ts, src: item.src,
    title: item.title, speak, hash: null, state: 'pending', ms: null,
  };
  ring.push(sq);
  byId.set(sq.id, sq);
  if (ring.length > RING_MAX) {
    const old = ring.shift()!;
    byId.delete(old.id);
  }
  fan({ type: 'item', item: sq });
  if (armed > 0) ensureAudio(sq);
}

/**
 * The bytes to play for an item id - synthesizing on demand when the item landed while nobody
 * was armed. Resolves null for an unknown id, or when synthesis failed within the wait.
 */
export function audioFor(id: string): Promise<{ hash: string } | null> {
  const item = byId.get(id);
  if (!item) return Promise.resolve(null);
  if (item.state === 'ready' && item.hash) return Promise.resolve({ hash: item.hash });
  ensureAudio(item);
  return new Promise((resolve) => {
    const off = subscribeSquawk((evt) => {
      const e = evt as { type?: string; id?: string; state?: string; hash?: string | null };
      if (e && e.type === 'audio' && e.id === id) {
        off();
        resolve(e.state === 'ready' && e.hash ? { hash: e.hash } : null);
      }
    });
    setTimeout(() => {
      off();
      resolve(item.hash ? { hash: item.hash } : null);
    }, 20_000);
  });
}

export function startSquawk(): void {
  if (started) return;
  started = true;
  subscribeNews((batch) => {
    for (const n of batch) handle(n);
  });
}

