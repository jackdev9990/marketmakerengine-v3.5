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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { subscribeNews } from './poller.js';
import { speakable } from './speak.js';
import { synthesize, piperStatus, piperFile, VOICES } from './piper.js';
import { BY_ID, VOICE_WIRES, impactOf } from './sources.js';
import type { NewsCategory, NewsItem } from './types.js';

/* --------------------------------------------------------------- desk settings
 *
 * ONE DESK, ONE VOICE: voice, speed and the speak filter are properties of the INSTALL, not of
 * a browser tab - the squawk is one voice in one room, and two tabs arguing about it would be
 * two squawks. They live in data/news/squawk-config.json (survives deploys, same as the X
 * session), validated on the way in, and the client edits them through /api/news/squawk/settings.
 */
const CONFIG_FILE = join('data', 'news', 'squawk-config.json');
const ALL_CATS: NewsCategory[] = ['crypto', 'stocks', 'macro', 'world'];

interface SquawkConfig {
  voice: string;
  lengthScale: number;
  /** Empty = speak everything; otherwise a headline must carry one of these categories. */
  cats: NewsCategory[];
  /** 'breaking' = only the fast wires get a voice (VOICE_WIRES); 'all' = the whole feed does. */
  lane: 'breaking' | 'all';
  /** The floor for what the desk will say. 'mid' (the default) drops the low-impact chatter;
   *  'high' keeps only the emergency-and-prints tier; 'low' would read the wire's shopping copy. */
  minImpact: 'high' | 'mid' | 'low';
}

const DEFAULTS: SquawkConfig = { voice: 'andrew', lengthScale: 1, cats: [], lane: 'breaking', minImpact: 'mid' };
let config: SquawkConfig = { ...DEFAULTS };

function loadConfig(): void {
  try {
    const raw = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Partial<SquawkConfig>;
    if (raw.voice && VOICES[raw.voice]) config.voice = raw.voice;
    if (Number.isFinite(raw.lengthScale)) config.lengthScale = Math.min(1.3, Math.max(0.7, Number(raw.lengthScale)));
    if (Array.isArray(raw.cats)) config.cats = raw.cats.filter((c) => ALL_CATS.includes(c as NewsCategory));
    if (raw.lane === 'breaking' || raw.lane === 'all') config.lane = raw.lane;
    if (raw.minImpact === 'high' || raw.minImpact === 'mid' || raw.minImpact === 'low') config.minImpact = raw.minImpact;
  } catch { /* no file yet: defaults are the config */ }
}

function saveConfig(): void {
  try {
    const dir = join('data', 'news');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
  } catch { /* a config that cannot persist still runs for this process */ }
}

export function squawkSettings() {
  return { voice: config.voice, lengthScale: config.lengthScale, cats: [...config.cats], lane: config.lane, minImpact: config.minImpact, voices: Object.keys(VOICES) };
}

export function updateSquawkSettings(patch: unknown): { ok: boolean; error?: string } {
  if (patch == null || typeof patch !== 'object') return { ok: false, error: 'body must be an object' };
  const p = patch as Partial<SquawkConfig>;
  if (p.voice !== undefined) {
    if (!VOICES[p.voice]) return { ok: false, error: 'unknown voice' };
    config.voice = p.voice;
  }
  if (p.lane !== undefined) {
    if (p.lane !== 'breaking' && p.lane !== 'all') return { ok: false, error: 'lane must be breaking or all' };
    config.lane = p.lane;
  }
  if (p.minImpact !== undefined) {
    if (p.minImpact !== 'high' && p.minImpact !== 'mid' && p.minImpact !== 'low') return { ok: false, error: 'minImpact must be high, mid or low' };
    config.minImpact = p.minImpact;
  }
  if (p.lengthScale !== undefined) {
    const n = Number(p.lengthScale);
    if (!Number.isFinite(n) || n < 0.7 || n > 1.3) return { ok: false, error: 'lengthScale must be 0.7-1.3' };
    config.lengthScale = n;
  }
  if (p.cats !== undefined) {
    if (!Array.isArray(p.cats)) return { ok: false, error: 'cats must be an array' };
    config.cats = p.cats.filter((c): c is NewsCategory => ALL_CATS.includes(c as NewsCategory));
  }
  saveConfig();
  return { ok: true };
}

const TEST_LINE = 'Squawk test. U S CPI year over year 3.2 percent, forecast 3.1, previous 3.4.';

/** The bytes for the settings panel's test button, in the CURRENT voice and speed. */
export async function testSpeak(): Promise<Buffer | null> {
  const r = await synthesize(TEST_LINE, { voice: config.voice, lengthScale: config.lengthScale });
  return r ? piperFile(r.hash) : null;
}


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
      const r = await synthesize(item.speak, { voice: config.voice, lengthScale: config.lengthScale });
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

/** Arming mid-stream: speak what is pending and genuinely FRESH. The archive rebuild fills the
 *  ring with the whole day as pending - without this window, one armed browser connecting after
 *  a deploy would have the box read the entire day aloud, one synthesis at a time. */
function kick(): void {
  const fresh = Date.now() - 120_000;
  for (const it of ring) {
    if (it.state === 'pending' && it.seen >= fresh) ensureAudio(it);
  }
}

function handle(item: NewsItem): void {
  /* The desk's speak filter: empty speaks everything, otherwise the headline must carry one of
     the categories the desk asked for. The text STILL flows to the ticker - this gate is about
     what gets a voice, not what gets a row. */
  if (config.cats.length && !item.cats.some((c) => config.cats.includes(c))) return;
  /* THE DESK LANE. "Breaking" speaks the fast wires only - the squawk transcriptions, their X
     originals, the wires, the econ calendar - because the room is for events, not for features.
     Everything the lane excludes still flows to the ticker; VOICE_WIRES in sources.ts is the
     roster, and "all" on the settings panel opens the whole feed back up. */
  if (config.lane === 'breaking' && !VOICE_WIRES.has(item.src)) return;
  /* THE IMPACT FLOOR. The wires speak events; the words wires use to talk about meetings about
     meetings never clear the bar. impactOf in sources.ts scores high / mid / low and the desk's
     floor (mid by default) decides which tiers get a voice. */
  if (impactOf(item.title) === 'low' || (config.minImpact === 'high' && impactOf(item.title) !== 'high')) return;
  /* The press-release wires are TICKER rows, not a script - see noVoice on the Source. A
     corporate wire files a headline every half minute and most of it is a product launch;
     the rows still flow to the feed, the desk just never reads them aloud. */
  if (BY_ID.get(item.src)?.noVoice) return;
  const speak = speakable(item.title);
  if (speak.length < 8) return;
  /* A headline the WIRE truncated - a trailing ellipsis, "Tyson faces opponent ..." - reads as
     a sentence the desk walked away from mid-word, the exact incompleteness the owner flagged.
     The row still shows on the ticker; the voice just declines to read half a story. */
  if (/(…|\.\.\.)\s*$/.test(item.title.trim())) return;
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
  loadConfig();
  rebuildFromArchive();
  subscribeNews((batch) => {
    for (const n of batch) handle(n);
  });
}

/* A RESTART WIPES THE RING, and with it the Replay button - a desk freshly deployed could not
 * say the last headline again, which is exactly when somebody presses it. The day files are
 * the archive the feed already keeps, so the ring is rebuilt from today and yesterday: rows
 * come back as text (nothing old is spoken), Replay synthesizes on demand, and catch-up on a
 * client reconnect still speaks only what is under 90 seconds old. */
function rebuildFromArchive(): void {
  const dir = join('data', 'news');
  const items: NewsItem[] = [];
  for (const offset of [0, 86_400_000]) {
    const file = join(dir, `${new Date(Date.now() - offset).toISOString().slice(0, 10)}.ndjson`);
    try {
      if (!existsSync(file)) continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { items.push(JSON.parse(line) as NewsItem); } catch { /* one bad line is not a feed */ }
      }
    } catch { /* unreadable day: the live wire carries on without it */ }
  }
  items.sort((a, b) => a.ts - b.ts);
  for (const n of items.slice(-60)) handle(n);
}

