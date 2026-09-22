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

const PIPER = process.env.SQUAWK_PIPER ?? 'http://127.0.0.1:5000';
const VOICE = process.env.SQUAWK_VOICE ?? 'en_US-norman-medium';
const LENGTH_SCALE = Number(process.env.SQUAWK_LENGTH_SCALE ?? 1);
const ROOT = join('data', 'squawk-audio');

/* Health is CACHED rather than probed per headline: an unhealthy Piper must not turn every item
 * into a fresh 2.5s timeout - the first item learns it, the next 15 seconds of items skip it. */
let ok: boolean | null = null;
let checkedAt = 0;
let lastError: string | null = null;
let synthCount = 0;
let totalMs = 0;

export function piperStatus() {
  return {
    voice: VOICE,
    ok,
    lastError,
    synthCount,
    avgMs: synthCount ? Math.round(totalMs / synthCount) : null,
  };
}

async function healthy(): Promise<boolean> {
  if (ok !== null && Date.now() - checkedAt < 15_000) return ok;
  try {
    const res = await fetch(`${PIPER}/info`, { signal: AbortSignal.timeout(2_500) });
    ok = res.ok;
    if (res.ok) lastError = null;
  } catch (e) {
    ok = false;
    lastError = String(e);
  }
  checkedAt = Date.now();
  return ok;
}

/**
 * Speak one string. Returns the content hash (the cache key) and how long synthesis took, or
 * null when Piper could not be reached - the caller keeps the text and says so.
 */
export async function synthesize(speak: string): Promise<{ hash: string; ms: number; cached: boolean } | null> {
  const hash = createHash('sha1').update(speak).digest('hex');
  const file = join(ROOT, `${hash}.wav`);
  if (existsSync(file)) return { hash, ms: 0, cached: true };
  if (!(await healthy())) return null;
  const t0 = Date.now();
  try {
    if (!existsSync(ROOT)) mkdirSync(ROOT, { recursive: true });
    const res = await fetch(`${PIPER}/synthesize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: speak, voice: VOICE, length_scale: LENGTH_SCALE }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      ok = false;
      lastError = `HTTP ${res.status}`;
      checkedAt = Date.now();
      return null;
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    /* Temp + rename: a request that reads the cache mid-write must never meet half a WAV. */
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, file);
    ok = true;
    lastError = null;
    const ms = Date.now() - t0;
    synthCount += 1;
    totalMs += ms;
    return { hash, ms, cached: false };
  } catch (e) {
    ok = false;
    lastError = String(e);
    checkedAt = Date.now();
    return null;
  }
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
