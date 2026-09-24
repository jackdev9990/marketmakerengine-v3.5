/* The voice, and the only code in this lane that talks to it.
 *
 * Piper runs as its OWN service on the box (deploy/piper-tts.service): `python3 -m
 * piper.http_server` holding the ONNX model warm in memory on 127.0.0.1:5000, loopback-only,
 * never proxied by nginx. A cold Piper load is seconds; a warm one answers a headline in a few
 * hundred milliseconds, which is the entire reason the service exists as a resident process.
 *
 * EVERY WAV IS CACHED ON DISK, keyed by the sha1 of the speakable text. A headline re-read -
 * by a second tab, the next day, after a restart - costs one file read and zero synthesis. The
 * cache also decouples the two failure modes: Piper down means text still flows and only the
 * voice is missing, which squawkStatus() says out loud rather than leaving "silent" ambiguous.
 *
 * The voice is en_US-norman-medium, the owner's pick. Medium quality on purpose: it synthesizes
 * roughly twice as fast as a .high voice for a sentence a reader wants NOW, and the whole model
 * is 63MB. Changing voice is one -m flag on the unit plus SQUAWK_VOICE here; nothing else knows.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* THE ENGINES, IN TRY ORDER. Edge (Microsoft's neural voices - the human-sounding ones the
 * squawk bots use) is PRIMARY: sub-second synthesis, zero CPU on this box. It is not an
 * official API and can vanish without notice, so Kokoro (offline, on-box) and then Piper
 * stand behind it - a desk armed mid-outage keeps a voice instead of a silence. Each engine
 * serves the same HTTP contract on its own loopback port; deploy/edge-server.py and
 * deploy/kokoro-server.py are the two new services. */
const BASES: string[] = [
  process.env.SQUAWK_PIPER ?? 'http://127.0.0.1:5002',
  ...(
    process.env.SQUAWK_PIPER_FALLBACKS
      ?? 'http://127.0.0.1:5001,http://127.0.0.1:5000'
  ).split(','),
].map((s) => s.trim()).filter(Boolean);
const VOICE = process.env.SQUAWK_VOICE ?? 'andrew';
const ROOT = join('data', 'squawk-audio');

/* The voices the settings panel may offer, by key. The KEY travels to whichever engine is
 * listening, and the engine translates it: edge-server.py maps these to neural voices,
 * kokoro-server.py falls back to its own default for a name it does not know. The cache key
 * carries the voice, so switching never replays an old voice's bytes. */
export const VOICES: Record<string, string> = {
  andrew: 'andrew',
  guy: 'guy',
  ava: 'ava',
  emma: 'emma',
  brian: 'brian',
  norman: 'norman',
  ryan: 'ryan',
};

/* Health is CACHED rather than probed per headline: an unhealthy engine must not turn every
 * item into a fresh 2.5s timeout - the first item learns it, the next 15 seconds of items
 * skip it. One health slot PER BASE, so a dead edge does not drag the living Kokoro down
 * with it. */
const health = new Map<string, { ok: boolean; at: number }>();
let lastError: string | null = null;
let synthCount = 0;
let totalMs = 0;

export function piperStatus() {
  const ok = BASES.some((b) => health.get(b)?.ok === true);
  return {
    voice: VOICE,
    ok,
    lastError,
    synthCount,
    avgMs: synthCount ? Math.round(totalMs / synthCount) : null,
  };
}

async function healthy(base: string): Promise<boolean> {
  const h = health.get(base);
  if (h && Date.now() - h.at < 15_000) return h.ok;
  try {
    const res = await fetch(`${base}/info`, { signal: AbortSignal.timeout(2_500) });
    health.set(base, { ok: res.ok, at: Date.now() });
    if (res.ok) lastError = null;
    return res.ok;
  } catch (e) {
    health.set(base, { ok: false, at: Date.now() });
    lastError = String(e);
    return false;
  }
}

/**
 * Speak one string. Returns the content hash (the cache key) and how long synthesis took, or
 * null when Piper could not be reached - the caller keeps the text and says so.
 *
 * Voice and speed ride per call (the desk's settings), and both are part of the cache key: a
 * voice switch must never replay the previous voice's bytes for a headline already spoken.
 */
export async function synthesize(
  speak: string,
  opts: { voice?: string; lengthScale?: number } = {},
): Promise<{ hash: string; ms: number; cached: boolean } | null> {
  const voiceKey = opts.voice != null && VOICES[opts.voice] ? opts.voice : 'andrew';
  const lengthScale = Math.min(1.3, Math.max(0.7, Number(opts.lengthScale) || 1));
  const hash = createHash('sha1').update(`${voiceKey}|${lengthScale}|${speak}`).digest('hex');
  const file = join(ROOT, `${hash}.wav`);
  if (existsSync(file)) return { hash, ms: 0, cached: true };
  const t0 = Date.now();
  for (const base of BASES) {
    if (!(await healthy(base))) continue;
    try {
      if (!existsSync(ROOT)) mkdirSync(ROOT, { recursive: true });
      const res = await fetch(`${base}/synthesize`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: speak, voice: VOICES[voiceKey], length_scale: lengthScale }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        health.set(base, { ok: false, at: Date.now() });
        lastError = `HTTP ${res.status} from ${base}`;
        continue;
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      /* Temp + rename: a request that reads the cache mid-write must never meet half a WAV. */
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, bytes);
      renameSync(tmp, file);
      health.set(base, { ok: true, at: Date.now() });
      lastError = null;
      const ms = Date.now() - t0;
      synthCount += 1;
      totalMs += ms;
      return { hash, ms, cached: false };
    } catch (e) {
      health.set(base, { ok: false, at: Date.now() });
      lastError = String(e);
    }
  }
  return null;
}

/** The cached bytes for a hash, or null. 404 upstream is a normal answer, not a fault. */
export function piperFile(hash: string): Buffer | null {
  if (!/^[a-f0-9]{40}$/.test(hash)) return null;
  try {
    return readFileSync(join(ROOT, `${hash}.wav`));
  } catch {
    return null;
  }
}
