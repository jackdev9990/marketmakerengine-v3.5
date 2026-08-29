/* WHERE THE REQUEST IS FROM, and whether an order may be routed from there.
 *
 * Hyperliquid does not serve US persons, and neither do the front ends people actually use to
 * reach it. This is that same posture, and it exists for one narrow purpose: the trade panel.
 * Nothing else on this site asks - charts, tapes, liquidation maps and the news feed are open to
 * everyone and stay that way.
 *
 * FAIL CLOSED. An undetermined country is a NO, a lookup that times out is a NO, a provider that
 * is down is a NO. The alternative - "we could not tell, so go ahead" - is the version of this
 * check that is worth nothing on the one day it matters.
 *
 * WHERE THE COUNTRY COMES FROM. This box is nginx on bare metal with no CDN in front, so there is
 * no cf-ipcountry header to read. The header IS checked first anyway, because it costs nothing
 * and because the day this site moves behind Cloudflare that becomes the fast, free, local
 * answer. Failing that it asks a public IP-geolocation service and CACHES the verdict per address
 * for a day: one lookup per visitor per day is well inside every free tier, and a cached hit
 * costs nothing on the order path.
 *
 * The honest limit, stated rather than implied: a client gate is a good-faith control, not a
 * wall. Everything below this line talks to Hyperliquid from the browser, so a determined person
 * with a VPN routes around it exactly as they route around every other front end's. It is here
 * because doing nothing is a different thing from being defeatable.
 */
import type { IncomingMessage } from 'node:http';

/* US and its territories return their OWN ISO codes - PR, GU, VI, AS, MP are not "US" to any
   geolocation provider - so they are named. Then the comprehensively sanctioned jurisdictions. */
const BLOCKED_COUNTRIES = new Set([
  'US', 'PR', 'GU', 'VI', 'AS', 'MP',
  'CU', 'IR', 'KP', 'SY',
]);

/* Region-level blocks inside an otherwise fine country. Ontario is Hyperliquid's own. */
const BLOCKED_REGIONS: Record<string, Set<string>> = {
  CA: new Set(['Ontario', 'ON']),
  UA: new Set(['Crimea', 'Sevastopol', 'Donetsk', 'Luhansk', '43', '40', '14', '09']),
};

/* What providers return when they could not place an address. Tor exits included. */
const UNDETERMINED = new Set(['XX', 'T1', 'ZZ', '']);

export type GeoVerdict = {
  allowed: boolean;
  country: string | null;
  region?: string | null;
  reason?: string;
  /* True when the request came from this machine - local development, where there is no public
     address to look up and refusing would make the panel untestable. Never true in production:
     nginx passes the real client address in X-Real-IP. */
  local?: boolean;
};

export function verdictFor(country: string | null, region: string | null): GeoVerdict {
  const c = country ? country.toUpperCase() : null;
  if (!c || UNDETERMINED.has(c)) return { allowed: false, country: c, region, reason: 'undetermined' };
  if (BLOCKED_COUNTRIES.has(c)) return { allowed: false, country: c, region, reason: 'restricted_country' };
  const regs = BLOCKED_REGIONS[c];
  if (regs && region && regs.has(String(region))) {
    return { allowed: false, country: c, region, reason: 'restricted_region' };
  }
  return { allowed: true, country: c, region };
}

/* ------------------------------------------------------------------ the address
 * X-Real-IP is what our own nginx sets, so it is trusted here and X-Forwarded-For is only read
 * when it is absent. Reading the LEFTMOST entry of a forwarded chain from an untrusted client is
 * the standard way to spoof this check; the leftmost entry is exactly what a client controls. */
export function clientIp(req: IncomingMessage): string | null {
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim();
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return (fwd.split(',')[0] ?? '').trim() || null;
  const raw = req.socket?.remoteAddress || null;
  return raw ? raw.replace(/^::ffff:/, '') : null;
}

function isLocal(ip: string | null): boolean {
  if (!ip) return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost'
    || /^10\./.test(ip) || /^192\.168\./.test(ip)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
    || /^fc00:/i.test(ip) || /^fe80:/i.test(ip);
}

/* ------------------------------------------------------------------- the cache
 * One entry per address for a day. Bounded, because an unbounded map keyed by remote input is a
 * memory leak with a nice name, and this box has a hard memory ceiling. */
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 20_000;
const cache = new Map<string, { at: number; v: GeoVerdict }>();

function cacheGet(ip: string): GeoVerdict | null {
  const hit = cache.get(ip);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) { cache.delete(ip); return null; }
  /* Refresh insertion order so the eviction below drops the genuinely cold entries. */
  cache.delete(ip);
  cache.set(ip, hit);
  return hit.v;
}

function cacheSet(ip: string, v: GeoVerdict) {
  cache.set(ip, { at: Date.now(), v });
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/* ---------------------------------------------------------------- the lookup
 * Two providers, both free and keyless, tried in order. ipwho.is speaks HTTPS on its free tier;
 * ip-api.com is the long-standing fallback and is plain HTTP unless you pay, which is acceptable
 * for a query whose entire content is an address the network already saw. Neither is trusted for
 * anything but a country code. A 2.5s budget each: this sits in front of a click, and a gate that
 * hangs is a gate nobody keeps. */
const LOOKUP_MS = 2500;

async function fetchJson(url: string): Promise<any | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LOOKUP_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function lookup(ip: string): Promise<{ country: string | null; region: string | null }> {
  const a = await fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code,region_code,region`);
  if (a && a.success !== false && a.country_code) {
    return { country: String(a.country_code), region: a.region_code ? String(a.region_code) : (a.region ? String(a.region) : null) };
  }
  const b = await fetchJson(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,region,regionName`);
  if (b && b.status === 'success' && b.countryCode) {
    return { country: String(b.countryCode), region: b.region ? String(b.region) : (b.regionName ? String(b.regionName) : null) };
  }
  return { country: null, region: null };
}

/**
 * The verdict for a request. Cached per address for a day; a failed lookup is NOT cached, so a
 * provider blip does not lock somebody out until tomorrow.
 */
export async function geoFor(req: IncomingMessage): Promise<GeoVerdict> {
  /* A CDN header, if one is ever in front of this. Free and local when it exists. */
  const cf = req.headers['cf-ipcountry'];
  if (typeof cf === 'string' && cf.trim()) {
    return verdictFor(cf.trim(), null);
  }

  const ip = clientIp(req);
  if (isLocal(ip)) return { allowed: true, country: null, local: true };
  if (!ip) return { allowed: false, country: null, reason: 'no_client_address' };

  const cached = cacheGet(ip);
  if (cached) return cached;

  const { country, region } = await lookup(ip);
  if (!country) return { allowed: false, country: null, reason: 'lookup_unavailable' };
  const v = verdictFor(country, region);
  cacheSet(ip, v);
  return v;
}
