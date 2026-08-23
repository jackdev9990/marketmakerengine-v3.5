/* An asset's own logo, downloaded once from the venue that lists it.
 *
 * "Add logos too for the assets that it affects." A pill that says BTC in bold is a label; a pill
 * with the coin's mark on it is recognised before it is read, which is the whole job of a pill in
 * a feed you are scanning rather than reading.
 *
 * Hyperliquid publishes the art for every market it lists - `/coins/BTC.svg` for the perpetuals
 * and `/coins/xyz%3AAAPL.svg` for the HIP-3 equities and commodities - which is exactly the
 * universe the dictionary was narrowed to. So the logos are the venue's own, not drawn here and
 * not scraped from a brand site: the same rule the source marks follow.
 *
 * Cached on disk and served from this origin, for the reasons marks.ts gives: one local URL per
 * asset, no row of requests to another host, and a feed that still draws when that host is slow.
 * An asset with no logo renders as its own initials in the client - a real fallback, because
 * three coins here are Bybit-only and Hyperliquid has no picture for them.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS, BY_SYM } from './assets.js';

const DIR = join('data', 'news', 'logos');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
/* An SVG mark is a couple of kilobytes. Anything much larger is a page, which is what a host
   answers a miss with. */
const MAX = 120_000;

interface Logo { bytes: Buffer; type: string }

const mem = new Map<string, Logo>();
/* A symbol whose logo does not exist must not be asked for again on every render. */
const missing = new Set<string>();

const svgish = (b: Buffer) => b.toString('ascii', 0, 400).includes('<svg');

function fromDisk(sym: string): Logo | null {
  const p = join(DIR, `${sym}.svg`);
  if (!existsSync(p)) return null;
  try {
    const bytes = readFileSync(p);
    if (!svgish(bytes)) return null;
    return { bytes, type: 'image/svg+xml' };
  } catch { return null; }
}

/** What the route serves. Null means the client draws the symbol's initials instead. */
export function logo(sym: string): Logo | null {
  const held = mem.get(sym);
  if (held) return held;
  const disk = fromDisk(sym);
  if (disk) { mem.set(sym, disk); return disk; }
  return null;
}

async function download(sym: string): Promise<boolean> {
  const def = BY_SYM.get(sym);
  if (!def || missing.has(sym)) return false;
  /* The venue's own path for the market. Encoded, because a HIP-3 market carries a colon. */
  const url = `https://app.hyperliquid.xyz/coins/${encodeURIComponent(def.market)}.svg`;
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) { missing.add(sym); return false; }
    const buf = Buffer.from(await res.arrayBuffer());
    /* A miss on this host answers 200 with the application's HTML shell, so the CONTENT decides,
       not the status code. */
    if (!buf.length || buf.length > MAX || !svgish(buf)) { missing.add(sym); return false; }
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    writeFileSync(join(DIR, `${sym}.svg`), buf);
    mem.set(sym, { bytes: buf, type: 'image/svg+xml' });
    return true;
  } catch { return false; }
}

/**
 * Fetch the logos that are missing, one at a time, at boot. Cheap after the first run because the
 * files stay on disk: a restart downloads nothing.
 */
export async function warmLogos(): Promise<void> {
  for (const a of ASSETS) {
    if (logo(a.sym)) continue;
    await download(a.sym);
    await new Promise((r) => setTimeout(r, 120));
  }
}

/** Which symbols have art, so the client can draw initials for the rest without a failed request. */
export const logoSyms = (): string[] => ASSETS.filter((a) => !!logo(a.sym)).map((a) => a.sym);
